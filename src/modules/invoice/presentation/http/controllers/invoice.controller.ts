import {
  Body,
  Controller,
  Get,
  HttpException,
  Inject,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { INTERNAL_HTTP_DI_TOKEN } from 'shared/application/di-tokens';
import { PeerService } from 'shared/application/http/peer-service.enum';
import { IInternalHttpClient } from 'shared/application/ports/internal-http-client.port';
import { InvoiceStatus } from '../../../domain/enums/invoice-status.enum';
import { InvoiceNotIssuedException } from '../../../domain/exceptions/invoice-not-issued.exception';
import { CommandBus, QueryBus } from '@nestjs/cqrs';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import type { Response } from 'express';
import type { InvoiceCancelResult } from '../../../application/commands/invoice-cancel/invoice-cancel.result';
import { InvoiceCancelCommand } from '../../../application/commands/invoice-cancel/invoice-cancel.command';
import { InvoiceGenerateCommand } from '../../../application/commands/invoice-generate/invoice-generate.command';
import { InvoiceGenerateResult } from '../../../application/commands/invoice-generate/invoice-generate.result';
import { InvoiceIssueCommand } from '../../../application/commands/invoice-issue/invoice-issue.command';
import { InvoiceIssueResult } from '../../../application/commands/invoice-issue/invoice-issue.result';
import { InvoiceUpdateCommand } from '../../../application/commands/invoice-update/invoice-update.command';
import {
  InvoiceDetailView,
  InvoiceListView,
} from '../../../application/ports/invoice-read.port';
import { InvoiceDetailQuery } from '../../../application/queries/invoice-detail/invoice-detail.query';
import { InvoiceCancelRequestGetByIdQuery } from '../../../application/queries/invoice-cancel-request-get-by-id/invoice-cancel-request-get-by-id.query';
import type { InvoiceCancelRequestGetByIdResult } from '../../../application/queries/invoice-cancel-request-get-by-id/invoice-cancel-request-get-by-id.result';
import { InvoiceListQuery } from '../../../application/queries/invoice-list/invoice-list.query';
import { InvoiceEntity } from '../../../domain/entities/invoice.entity';
import { AuthenticatedUser } from 'shared/application/auth/authenticated-user';
import { PaginatedResult } from 'shared/application/pagination/paginated-result';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { Uuid } from 'shared/domain/value-objects/uuid.vo';
import { ApiSuccessResponse } from 'shared/presentation/decorators/api-success-response.decorator';
import {
  AllowLocked,
  Roles,
} from 'shared/presentation/decorators/auth/access-control.decorators';
import { CurrentUser } from 'shared/presentation/decorators/auth/current-user.decorator';
import { ResponseCode } from 'shared/presentation/decorators/response-code.decorator';
import { PaginatedResponseDto } from 'shared/presentation/pagination/paginated.response.dto';
import { InvoiceCancelResponseCodeConstant } from '../constants/invoice-cancel-response-code.constant';
import { InvoiceCancelRequestDto } from '../requests/invoice-cancel.request.dto';
import { InvoiceGenerateRequestDto } from '../requests/invoice-generate.request.dto';
import { InvoiceIssueRequestDto } from '../requests/invoice-issue.request.dto';
import { InvoiceListRequest } from '../requests/invoice-list.request.dto';
import { InvoiceUpdateRequestDto } from '../requests/invoice-update.request.dto';
import { InvoiceCancelResultResponseDto } from '../responses/invoice-cancel-result.response.dto';
import { InvoiceCancelResponseDto } from '../responses/invoice-cancel.response.dto';
import { InvoiceDetailResponseDto } from '../responses/invoice-detail.response.dto';
import { InvoiceGenerateResponseDto } from '../responses/invoice-generate.response.dto';
import { InvoiceIssueResponseDto } from '../responses/invoice-issue.response.dto';
import { InvoiceListResponseDto } from '../responses/invoice-list.response.dto';
import { InvoiceUpdateResponseDto } from '../responses/invoice-update.response.dto';
import { InvoiceTenantDetailResponseDto } from '../responses/invoice-tenant-detail.response.dto';
import { PaymentCancelOperationDto } from '../responses/payment-cancel-operation.dto';

@ApiTags('Invoice')
@ApiBearerAuth()
@Roles(UserRole.LANDLORD)
@Controller('invoices')
export class InvoiceController {
  constructor(
    private readonly commands: CommandBus,
    private readonly queries: QueryBus,
    @Inject(INTERNAL_HTTP_DI_TOKEN.CLIENT)
    private readonly peers: IInternalHttpClient,
  ) {}

  @Post('generate')
  @HttpCode(HttpStatus.OK)
  @ResponseCode('INVOICES_GENERATED')
  @ApiOperation({
    operationId: 'postInvoicesGenerate',
    summary:
      'Generate or recalculate pending invoices for a building and period',
  })
  @ApiSuccessResponse({
    status: HttpStatus.OK,
    code: 'INVOICES_GENERATED',
    dataDto: InvoiceGenerateResponseDto,
  })
  async generate(
    @CurrentUser() user: AuthenticatedUser,
    @Body() request: InvoiceGenerateRequestDto,
  ): Promise<InvoiceGenerateResponseDto> {
    const result = await this.commands.execute<
      InvoiceGenerateCommand,
      InvoiceGenerateResult
    >(request.toCommand(user.id));
    return InvoiceGenerateResponseDto.fromResult(result);
  }

  @Post('issue-invoice')
  @HttpCode(HttpStatus.OK)
  @ResponseCode('INVOICES_ISSUE_REQUESTED')
  @ApiOperation({
    operationId: 'postInvoicesIssueInvoice',
    summary: 'Issue invoices',
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    description: 'UUID identifying this batch request for 24-hour replay',
    schema: { type: 'string', format: 'uuid' },
  })
  @ApiSuccessResponse({
    status: HttpStatus.OK,
    code: 'INVOICES_ISSUE_REQUESTED',
    dataDto: InvoiceIssueResponseDto,
  })
  async issue(
    @CurrentUser() user: AuthenticatedUser,
    @Headers('idempotency-key') key: string | undefined,
    @Body() request: InvoiceIssueRequestDto,
  ): Promise<InvoiceIssueResponseDto> {
    const result = await this.commands.execute<
      InvoiceIssueCommand,
      InvoiceIssueResult
    >(request.toCommand(user.id, key));
    return InvoiceIssueResponseDto.fromResult(result);
  }

  @Get()
  @AllowLocked(UserRole.LANDLORD)
  @HttpCode(HttpStatus.OK)
  @ResponseCode('INVOICES_FETCHED')
  @ApiOperation({
    operationId: 'getInvoices',
    summary: 'List landlord invoices',
  })
  async list(
    @CurrentUser() user: AuthenticatedUser,
    @Query() request: InvoiceListRequest,
  ): Promise<PaginatedResponseDto<InvoiceListResponseDto>> {
    const result = await this.queries.execute<
      InvoiceListQuery,
      PaginatedResult<InvoiceListView>
    >(new InvoiceListQuery(user.id, request));
    return PaginatedResponseDto.create({
      data: result.data.map(InvoiceListResponseDto.fromView),
      pagination: result.pagination,
    });
  }

  @Get(':invoiceId/cancel-requests/:requestId')
  @AllowLocked(UserRole.LANDLORD)
  @HttpCode(HttpStatus.OK)
  @ResponseCode(
    InvoiceCancelResponseCodeConstant.INVOICE_CANCELLATION_STATUS_FETCHED,
  )
  @ApiOperation({
    operationId: 'getInvoiceCancelRequestStatus',
    summary: 'Read invoice cancellation operation status',
  })
  @ApiSuccessResponse({
    status: HttpStatus.OK,
    code: InvoiceCancelResponseCodeConstant.INVOICE_CANCELLATION_STATUS_FETCHED,
    dataDto: PaymentCancelOperationDto,
  })
  @ApiResponse({ status: 401, description: 'UNAUTHORIZED' })
  @ApiResponse({ status: 403, description: 'FORBIDDEN' })
  @ApiResponse({
    status: 404,
    description: 'INVOICE_NOT_FOUND or CANCELLATION_REQUEST_NOT_FOUND',
  })
  async cancelRequestStatus(
    @CurrentUser() user: AuthenticatedUser,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: Uuid,
    @Param('requestId', ParseUUIDPipe) requestId: Uuid,
  ): Promise<PaymentCancelOperationDto> {
    const operation = await this.queries.execute<
      InvoiceCancelRequestGetByIdQuery,
      InvoiceCancelRequestGetByIdResult
    >(new InvoiceCancelRequestGetByIdQuery(invoiceId, requestId, user.id));
    return PaymentCancelOperationDto.fromResult(operation);
  }

  @Get(':invoiceId')
  @Roles(UserRole.LANDLORD, UserRole.TENANT)
  @AllowLocked(UserRole.LANDLORD, UserRole.TENANT)
  @HttpCode(HttpStatus.OK)
  @ResponseCode('INVOICE_FETCHED')
  @ApiOperation({
    operationId: 'getInvoicesInvoiceid',
    summary: 'Get invoice detail',
  })
  @ApiSuccessResponse({
    status: HttpStatus.OK,
    code: 'INVOICE_FETCHED',
    dataDto: InvoiceDetailResponseDto,
  })
  async detail(
    @CurrentUser() user: AuthenticatedUser,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: Uuid,
  ): Promise<InvoiceDetailResponseDto | InvoiceTenantDetailResponseDto> {
    const view = await this.queries.execute<
      InvoiceDetailQuery,
      InvoiceDetailView
    >(new InvoiceDetailQuery(invoiceId, user.id, user.role));
    return user.role === UserRole.TENANT
      ? InvoiceTenantDetailResponseDto.fromView(view)
      : InvoiceDetailResponseDto.fromView(view);
  }

  @Patch(':invoiceId')
  @HttpCode(HttpStatus.OK)
  @ResponseCode('INVOICE_UPDATED')
  @ApiOperation({
    operationId: 'patchInvoicesInvoiceid',
    summary: 'Update pending invoice',
  })
  @ApiSuccessResponse({
    status: HttpStatus.OK,
    code: 'INVOICE_UPDATED',
    dataDto: InvoiceUpdateResponseDto,
  })
  async update(
    @CurrentUser() user: AuthenticatedUser,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: Uuid,
    @Body() request: InvoiceUpdateRequestDto,
  ): Promise<InvoiceUpdateResponseDto> {
    const invoice = await this.commands.execute<
      InvoiceUpdateCommand,
      InvoiceEntity
    >(request.toCommand(invoiceId, user.id));
    return InvoiceUpdateResponseDto.fromDomain(invoice);
  }

  @Post(':invoiceId/mark-paid')
  @HttpCode(HttpStatus.OK)
  @ResponseCode('INVOICE_MARKED_PAID')
  @ApiOperation({
    operationId: 'postInvoicesInvoiceidMarkPaid',
    summary: 'Record the remaining amount as a manual payment receipt',
  })
  @ApiSuccessResponse({
    code: 'INVOICE_MARKED_PAID',
    dataDto: InvoiceDetailResponseDto,
  })
  async markPaid(
    @CurrentUser() user: AuthenticatedUser,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: Uuid,
  ): Promise<InvoiceDetailResponseDto> {
    const view = await this.queries.execute<
      InvoiceDetailQuery,
      InvoiceDetailView
    >(new InvoiceDetailQuery(invoiceId, user.id, user.role));
    if (view.invoice.status === InvoiceStatus.PAID)
      return InvoiceDetailResponseDto.fromView(view);
    if (view.invoice.status !== InvoiceStatus.ISSUED)
      throw new InvoiceNotIssuedException();

    const result = await this.peers.post<{ code?: string }>(
      PeerService.PAYMENT,
      `/internal/payments/invoice-collections/${invoiceId}/settle-remainder`,
      { landlordId: user.id },
    );
    if (
      result.kind === 'response' &&
      result.httpStatus === HttpStatus.NO_CONTENT
    ) {
      return InvoiceDetailResponseDto.fromView(view);
    }
    if (
      result.kind === 'response' &&
      result.httpStatus === HttpStatus.CONFLICT
    ) {
      throw new HttpException(
        { code: result.body?.code ?? 'INVOICE_NOT_ISSUED' },
        HttpStatus.CONFLICT,
      );
    }
    throw new HttpException(
      { code: 'DEPENDENCY_UNAVAILABLE' },
      HttpStatus.SERVICE_UNAVAILABLE,
    );
  }

  @Post(':invoiceId/cancel-invoice')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    operationId: 'postInvoicesInvoiceidCancelInvoice',
    summary: 'Void an invoice',
  })
  @ApiSuccessResponse({
    status: HttpStatus.OK,
    code: InvoiceCancelResponseCodeConstant.INVOICE_CANCELLED,
    dataDto: InvoiceCancelResponseDto,
  })
  @ApiHeader({
    name: 'Idempotency-Key',
    required: true,
    schema: { type: 'string', format: 'uuid' },
    description:
      'Cancellation request ID. Legacy pending invoices can omit it.',
  })
  @ApiSuccessResponse({
    status: HttpStatus.ACCEPTED,
    code: InvoiceCancelResponseCodeConstant.INVOICE_CANCELLATION_PENDING,
    dataDto: PaymentCancelOperationDto,
  })
  @ApiResponse({
    status: 400,
    description: 'BAD_REQUEST or INVALID_REQUEST_BODY',
  })
  @ApiResponse({ status: 401, description: 'UNAUTHORIZED' })
  @ApiResponse({ status: 403, description: 'FORBIDDEN' })
  @ApiResponse({ status: 404, description: 'INVOICE_NOT_FOUND' })
  @ApiResponse({
    status: 409,
    description:
      'INVOICE_ALREADY_PAID, INVOICE_ALREADY_VOIDED, INVOICE_HAS_RECEIPTS, INVOICE_PAYMENT_CLOSING, or IDEMPOTENCY_KEY_REUSED',
  })
  @ApiResponse({ status: 422, description: 'VALIDATION_FAILED' })
  @ApiResponse({ status: 429, description: 'Too many requests' })
  @ApiResponse({ status: 500, description: 'INTERNAL_SERVER_ERROR' })
  @ApiResponse({ status: 503, description: 'DEPENDENCY_UNAVAILABLE' })
  async cancel(
    @CurrentUser() user: AuthenticatedUser,
    @Param('invoiceId', ParseUUIDPipe) invoiceId: Uuid,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Body() request: InvoiceCancelRequestDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<InvoiceCancelResultResponseDto> {
    const result = await this.commands.execute<
      InvoiceCancelCommand,
      InvoiceCancelResult
    >(
      InvoiceCancelRequestDto.toCommand(
        request,
        invoiceId,
        user.id,
        idempotencyKey,
      ),
    );
    const dto = InvoiceCancelResultResponseDto.fromResult(result);
    response.status(dto.statusCode);
    return dto;
  }
}
