import { GeocodingFailedException } from 'modules/building/application/exceptions/geocoding-failed.exception';
import { GeocodingUnavailableException } from 'modules/building/application/exceptions/geocoding-unavailable.exception';
import { BuildingValidateAddressQuery } from 'modules/building/application/queries/building-validate-address/building-validate-address.query';
import { BuildingValidateAddressQueryHandler } from 'modules/building/application/queries/building-validate-address/building-validate-address.query.handler';

describe('BuildingValidateAddressQueryHandler', () => {
  const geocoding = {
    geocode: jest.fn(),
  };
  const handler = new BuildingValidateAddressQueryHandler(geocoding);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns geocoded coordinates for a valid building address', async () => {
    geocoding.geocode.mockResolvedValueOnce({
      latitude: 16.060512,
      longitude: 108.221401,
    });

    const result = await handler.execute(
      new BuildingValidateAddressQuery(
        'Thành phố Đà Nẵng',
        'Phường Hải Châu',
        '12 Nguyễn Văn Linh',
      ),
    );

    expect(geocoding.geocode).toHaveBeenCalledWith({
      province: 'Thành phố Đà Nẵng',
      ward: 'Phường Hải Châu',
      address: '12 Nguyễn Văn Linh',
    });
    expect(result).toEqual({
      latitude: 16.060512,
      longitude: 108.221401,
    });
  });

  it('propagates GeocodingFailedException when the address cannot be located', async () => {
    geocoding.geocode.mockRejectedValueOnce(
      new GeocodingFailedException('no precise result in province'),
    );

    await expect(
      handler.execute(
        new BuildingValidateAddressQuery(
          'Thành phố Đà Nẵng',
          'Phường Hải Châu',
          'Địa chỉ không tồn tại',
        ),
      ),
    ).rejects.toMatchObject({
      statusCode: 422,
      code: 'GEOCODING_FAILED',
    });
  });

  it('propagates GeocodingUnavailableException when geocoding provider is unavailable', async () => {
    geocoding.geocode.mockRejectedValueOnce(
      new GeocodingUnavailableException('timeout'),
    );

    await expect(
      handler.execute(
        new BuildingValidateAddressQuery(
          'Thành phố Đà Nẵng',
          'Phường Hải Châu',
          '12 Nguyễn Văn Linh',
        ),
      ),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'GEOCODING_UNAVAILABLE',
    });
  });
});
