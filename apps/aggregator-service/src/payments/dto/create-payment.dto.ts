import { IsInt, IsOptional, IsString, Length, Matches, Max, MaxLength, Min } from 'class-validator';

export class CreatePaymentDto {
  /** Integer minor units. Greater than zero. */
  @IsInt()
  @Min(1)
  @Max(100_000_000)
  amountCents: number;

  /** ISO-4217 alphabetic code, three uppercase letters. */
  @IsString()
  @Matches(/^[A-Z]{3}$/, { message: 'currency must be a three-letter ISO-4217 code' })
  currency: string;

  /** An opaque token from the gateway. Never a card number. */
  @IsString()
  @Length(1, 128)
  cardToken: string;

  @IsOptional()
  @IsString()
  @MaxLength(280)
  description?: string;
}
