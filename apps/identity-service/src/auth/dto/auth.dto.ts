import { IsEmail, IsNotEmpty, IsString, Length, MaxLength } from 'class-validator';

export class LoginRequestDto {
  @IsEmail()
  @MaxLength(320)
  email: string;

  @IsString()
  @Length(1, 128)
  password: string;
}

export class RefreshRequestDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  refreshToken: string;
}
