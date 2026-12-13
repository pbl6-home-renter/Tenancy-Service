import { RoommateBioRequiredException } from 'modules/roommate-profile/domain/exceptions/roommate-bio-required.exception';
import { RoommateBudgetInvalidException } from 'modules/roommate-profile/domain/exceptions/roommate-budget-invalid.exception';
import { RoommateBudgetRangeInvalidException } from 'modules/roommate-profile/domain/exceptions/roommate-budget-range-invalid.exception';
import { RoommateMoveInDateInvalidException } from 'modules/roommate-profile/domain/exceptions/roommate-move-in-date-invalid.exception';
import { RoommateProfileDetails } from 'modules/roommate-profile/domain/value-objects/roommate-profile-details.vo';
import { ValidationException } from 'shared/domain/exceptions/validation.exception';

function expectDomainError(
  fn: () => unknown,
  ExceptionClass: new (...args: never[]) => Error,
  code: string,
): void {
  let caught: unknown;
  try {
    fn();
  } catch (error) {
    caught = error;
  }
  expect(caught).toBeInstanceOf(ExceptionClass);
  expect((caught as { statusCode: number; code: string }).statusCode).toBe(422);
  expect((caught as { statusCode: number; code: string }).code).toBe(code);
}

describe('RoommateProfileDetails', () => {
  it('throws ValidationException when isVisible is not a boolean', () => {
    expectDomainError(
      () =>
        RoommateProfileDetails.create({
          isVisible: undefined as unknown as boolean,
        }),
      ValidationException,
      'VALIDATION_FAILED',
    );
  });

  it('throws RoommateBioRequiredException when visible profile has empty bio', () => {
    expectDomainError(
      () =>
        RoommateProfileDetails.create({
          isVisible: true,
          bio: '   ',
        }),
      RoommateBioRequiredException,
      'ROOMMATE_BIO_REQUIRED',
    );
  });

  it('throws RoommateBudgetInvalidException for negative or non-integer budget before range check', () => {
    expectDomainError(
      () =>
        RoommateProfileDetails.create({
          isVisible: false,
          budgetMin: 1000,
          budgetMax: -1,
        }),
      RoommateBudgetInvalidException,
      'ROOMMATE_BUDGET_INVALID',
    );

    expectDomainError(
      () =>
        RoommateProfileDetails.create({
          isVisible: false,
          budgetMin: 1.5,
          budgetMax: 1000,
        }),
      RoommateBudgetInvalidException,
      'ROOMMATE_BUDGET_INVALID',
    );

    expectDomainError(
      () =>
        RoommateProfileDetails.create({
          isVisible: false,
          budgetMin: 1_000_000_000_000_000,
        }),
      RoommateBudgetInvalidException,
      'ROOMMATE_BUDGET_INVALID',
    );
  });

  it('throws RoommateBudgetRangeInvalidException when budgetMin exceeds budgetMax', () => {
    expectDomainError(
      () =>
        RoommateProfileDetails.create({
          isVisible: false,
          budgetMin: 100_000_000,
          budgetMax: 10_000_000,
        }),
      RoommateBudgetRangeInvalidException,
      'BUDGET_RANGE_INVALID',
    );
  });

  it('throws RoommateMoveInDateInvalidException when moveInOn is not a valid calendar date', () => {
    expectDomainError(
      () =>
        RoommateProfileDetails.create({
          isVisible: false,
          moveInOn: '2026-02-30',
        }),
      RoommateMoveInDateInvalidException,
      'ROOMMATE_MOVE_IN_DATE_INVALID',
    );
  });

  it('creates and normalizes valid profile details', () => {
    const details = RoommateProfileDetails.create({
      isVisible: true,
      bio: '  Clean and quiet  ',
      budgetMin: 2_000_000,
      budgetMax: 3_500_000,
      moveInOn: '2026-10-01',
    });

    expect(details.value.isVisible).toBe(true);
    expect(details.value.bio).toBe('Clean and quiet');
    expect(details.value.budgetMin).toBe(2_000_000);
    expect(details.value.budgetMax).toBe(3_500_000);
    expect(details.value.moveInOn).toBe('2026-10-01');
  });
});
