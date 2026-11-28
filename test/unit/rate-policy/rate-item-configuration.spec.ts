import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { getMetadataArgsStorage, ValueTransformer } from 'typeorm';
import { RateItemRequest } from 'modules/rate-policy/presentation/http/requests/rate-item.request.dto';
import { RatePolicyEntity } from 'modules/rate-policy/domain/entities/rate-policy.entity';
import { RatePolicyScope } from 'modules/rate-policy/domain/enums/rate-policy-scope.enum';
import { RatePolicyMapper } from 'modules/rate-policy/infrastructure/persistence/mappers/rate-policy.mapper';
import { RatePolicyTypeormEntity } from 'modules/rate-policy/infrastructure/persistence/rate-policy.typeorm-entity';
import { generateUuid } from 'shared/domain/value-objects/uuid.vo';

jest.mock('@nestjs/swagger', () => ({
  ApiProperty: () => () => undefined,
  ApiPropertyOptional: () => () => undefined,
}));

it('accepts electricity per_head through DTO validation and preserves it through JSON persistence and reconstitution', () => {
  const request = plainToInstance(RateItemRequest, {
    type: 'electricity',
    name: 'Electricity per person',
    rateKind: 'per_head',
    unitPrice: '100000.50',
    billingUnit: 'person',
  });
  expect(validateSync(request)).toEqual([]);
  const rates = RateItemRequest.toDomain([request]);
  const policy = RatePolicyEntity.create({
    landlordId: generateUuid(),
    scope: RatePolicyScope.BUILDING,
    buildingId: generateUuid(),
    roomId: null,
    rates,
  });
  const stored = RatePolicyMapper.toPersistence(policy);
  const transformer = getMetadataArgsStorage().columns.find(
    (column) =>
      column.target === RatePolicyTypeormEntity &&
      column.propertyName === 'rates',
  )!.options.transformer as ValueTransformer;
  stored.rates = transformer.from(
    JSON.parse(JSON.stringify(transformer.to(stored.rates))),
  );
  const restored = RatePolicyMapper.toDomain(stored);
  expect(restored.rates[0].toProps()).toEqual(rates[0].toProps());
  expect(restored.rates[0].toProps()).toMatchObject({
    type: 'electricity',
    rateKind: 'per_head',
    billingUnit: 'person',
    unitPrice: '100000.50',
    steps: null,
  });
});
