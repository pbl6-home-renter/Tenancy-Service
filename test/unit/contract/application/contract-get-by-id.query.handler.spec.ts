jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
}));

import { ContractGetByIdQuery } from 'modules/contract/application/queries/contract-get-by-id/contract-get-by-id.query';
import { ContractGetByIdQueryHandler } from 'modules/contract/application/queries/contract-get-by-id/contract-get-by-id.query.handler';
import { ContractForbiddenException } from 'modules/contract/domain/exceptions/contract-forbidden.exception';
import { ContractNotFoundException } from 'modules/contract/domain/exceptions/contract-not-found.exception';
import { ContractMemberRepository } from 'modules/contract/domain/repositories/contract-member.repository';
import {
  ContractReadRepository,
  ContractRoomBuildingInfo,
} from 'modules/contract/domain/repositories/contract-read.repository';
import { ContractRepository } from 'modules/contract/domain/repositories/contract.repository';
import { ContractDetailResponseDto } from 'modules/contract/presentation/http/responses/contract-detail.response.dto';
import { ContractListItemResponseDto } from 'modules/contract/presentation/http/responses/contract-list-item.response.dto';
import { UserRole } from 'shared/domain/enums/user-role.enum';
import { UserStatus } from 'shared/domain/enums/user-status.enum';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';
import { createContract } from '../support/contract-link.fixture';

function setup(options: {
  contract: ReturnType<typeof createContract> | null;
  roomInfo: ContractRoomBuildingInfo | null;
  isActiveMember?: boolean;
}) {
  const contractRepository = {
    findById: jest.fn(async () => options.contract),
  };
  const memberRepository = {
    existsActiveByContractAndTenant: jest.fn(
      async () => options.isActiveMember ?? false,
    ),
  };
  const readRepository = {
    findRoomBuildingByRoomId: jest.fn(async () => options.roomInfo),
  };
  const handler = new ContractGetByIdQueryHandler(
    contractRepository as unknown as ContractRepository,
    memberRepository as unknown as ContractMemberRepository,
    readRepository as unknown as ContractReadRepository,
  );
  return { handler, contractRepository, memberRepository, readRepository };
}

describe('ContractGetByIdQueryHandler & contract DTOs', () => {
  it('returns contract along with roomName, buildingId and buildingName for owner landlord', async () => {
    const landlordId = generateUuid();
    const contract = createContract(null, landlordId);
    const roomInfo: ContractRoomBuildingInfo = {
      roomName: 'P.201',
      buildingId: generateUuid(),
      buildingName: 'Nhà trọ Bình Minh',
    };
    const { handler, readRepository } = setup({ contract, roomInfo });

    const result = await handler.execute(
      new ContractGetByIdQuery(contract.id, {
        id: landlordId,
        role: UserRole.LANDLORD,
        status: UserStatus.ACTIVE,
      }),
    );

    expect(readRepository.findRoomBuildingByRoomId).toHaveBeenCalledWith(
      contract.roomId,
    );
    const dto = ContractDetailResponseDto.fromDomain(result.contract, result);
    expect(dto.roomId).toBe(contract.roomId);
    expect(dto.roomName).toBe('P.201');
    expect(dto.buildingId).toBe(roomInfo.buildingId);
    expect(dto.buildingName).toBe('Nhà trọ Bình Minh');
  });

  it('allows active contract member tenant and rejects unrelated users before loading room info', async () => {
    const landlordId = generateUuid();
    const memberTenantId = generateUuid();
    const contract = createContract(landlordId);
    const roomInfo: ContractRoomBuildingInfo = {
      roomName: 'P.301',
      buildingId: generateUuid(),
      buildingName: 'Nhà trọ Hoa Sen',
    };

    const allowed = setup({ contract, roomInfo, isActiveMember: true });
    const detail = await allowed.handler.execute(
      new ContractGetByIdQuery(contract.id, {
        id: memberTenantId,
        role: UserRole.TENANT,
        status: UserStatus.ACTIVE,
      }),
    );
    expect(detail.buildingName).toBe('Nhà trọ Hoa Sen');

    const denied = setup({ contract, roomInfo, isActiveMember: false });
    await expect(
      denied.handler.execute(
        new ContractGetByIdQuery(contract.id, {
          id: generateUuid(),
          role: UserRole.TENANT,
          status: UserStatus.ACTIVE,
        }),
      ),
    ).rejects.toBeInstanceOf(ContractForbiddenException);
    expect(
      denied.readRepository.findRoomBuildingByRoomId,
    ).not.toHaveBeenCalled();
  });

  it('throws ContractNotFoundException when contract or room context does not exist', async () => {
    const landlordId = generateUuid();
    const missing = setup({ contract: null, roomInfo: null });
    await expect(
      missing.handler.execute(
        new ContractGetByIdQuery(generateUuid(), {
          id: landlordId,
          role: UserRole.LANDLORD,
          status: UserStatus.ACTIVE,
        }),
      ),
    ).rejects.toBeInstanceOf(ContractNotFoundException);

    const contract = createContract(null, landlordId);
    const missingRoom = setup({ contract, roomInfo: null });
    await expect(
      missingRoom.handler.execute(
        new ContractGetByIdQuery(contract.id, {
          id: landlordId,
          role: UserRole.LANDLORD,
          status: UserStatus.ACTIVE,
        }),
      ),
    ).rejects.toBeInstanceOf(ContractNotFoundException);
  });

  it('maps buildingId and buildingName in ContractListItemResponseDto', () => {
    const landlordId = generateUuid();
    const contract = createContract(null, landlordId);
    const buildingId = generateUuid();
    const dto = ContractListItemResponseDto.fromReadModel({
      id: contract.id,
      roomId: contract.roomId,
      roomName: 'P.102',
      buildingId,
      buildingName: 'Tòa nhà Sao Mai',
      tenantName: contract.tenantName,
      tenantPhone: contract.tenantPhone,
      status: contract.status,
      rentPrice: contract.rentPrice,
      depositAmount: contract.depositAmount,
      startDate: contract.startDate,
      endDate: contract.endDate,
    });

    expect(dto.roomName).toBe('P.102');
    expect(dto.buildingId).toBe(buildingId);
    expect(dto.buildingName).toBe('Tòa nhà Sao Mai');
  });
});
