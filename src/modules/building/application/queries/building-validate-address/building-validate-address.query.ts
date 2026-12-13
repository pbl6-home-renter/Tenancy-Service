import { IQuery } from '@nestjs/cqrs';

export class BuildingValidateAddressQuery implements IQuery {
  constructor(
    public readonly province: string,
    public readonly ward: string,
    public readonly address: string,
  ) {}
}
