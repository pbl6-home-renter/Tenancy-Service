import { ApiProperty, ApiSchema } from '@nestjs/swagger';
import { IsString, Length } from 'class-validator';
import { BuildingValidateAddressQuery } from '../../../application/queries/building-validate-address/building-validate-address.query';

@ApiSchema({ name: 'BuildingValidateAddressRequestDto' })
export class BuildingValidateAddressRequestDto {
  @ApiProperty({
    minLength: 1,
    maxLength: 100,
    example: 'Thành phố Đà Nẵng',
  })
  @IsString()
  @Length(1, 100)
  province: string;

  @ApiProperty({ minLength: 1, maxLength: 100, example: 'Phường Hải Châu' })
  @IsString()
  @Length(1, 100)
  ward: string;

  @ApiProperty({ minLength: 1, maxLength: 254, example: '12 Nguyễn Văn Linh' })
  @IsString()
  @Length(1, 254)
  address: string;

  static toQuery(
    request: BuildingValidateAddressRequestDto,
  ): BuildingValidateAddressQuery {
    return new BuildingValidateAddressQuery(
      request.province,
      request.ward,
      request.address,
    );
  }
}
