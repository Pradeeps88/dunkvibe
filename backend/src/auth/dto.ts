import { IsBoolean, IsEmail, IsIn, IsOptional, IsString, MinLength, Matches } from 'class-validator';

export class RegisterDto {
  @IsString() @MinLength(2) name!: string;
  @IsEmail() email!: string;
  @IsString() @MinLength(8)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, { message: 'Password must contain letters and numbers' })
  password!: string;
  @Matches(/^[6-9]\d{9}$/, { message: 'Enter a valid 10-digit Indian mobile number' }) phone!: string;
  @Matches(/^\d{6}$/, { message: 'OTP must be 6 digits' }) otp!: string;
}

export class SendOtpDto {
  @IsEmail({}, { message: 'Enter a valid email address' }) email!: string;
}

export class LoginDto {
  @IsEmail() email!: string;
  @IsString() password!: string;
  @IsIn(['CUSTOMER', 'ADMIN']) portal!: 'CUSTOMER' | 'ADMIN';
  @IsOptional() @IsBoolean() rememberMe?: boolean;
}

export class ResetPasswordDto {
  @IsEmail({}, { message: 'Enter a valid email address' }) email!: string;
  @Matches(/^\d{6}$/, { message: 'OTP must be 6 digits' }) otp!: string;
  @IsString() @MinLength(8)
  @Matches(/^(?=.*[A-Za-z])(?=.*\d).+$/, { message: 'Password must contain letters and numbers' })
  password!: string;
}
