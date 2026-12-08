import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsBoolean, IsInt, IsOptional, IsString, Min, MinLength, ValidateNested } from 'class-validator';

export class VariantDto {
  @IsString() size!: string;
  @IsInt() @Min(0) stock!: number;
}

export class CreateProductDto {
  @IsString() @MinLength(2) name!: string;
  @IsString() description!: string;
  @IsInt() @Min(1) price!: number;
  @IsInt() @Min(1) mrp!: number;
  @IsString() categoryId!: string;
  @IsOptional() @IsString() color?: string;
  @IsOptional() @IsString() imageUrl?: string;
  @IsOptional() @IsString() fabric?: string;
  @IsOptional() @IsString() fit?: string;
  @IsOptional() @IsBoolean() isFeatured?: boolean;
  @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => VariantDto) variants!: VariantDto[];
}

export class UpdateProductDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsInt() @Min(1) price?: number;
  @IsOptional() @IsInt() @Min(1) mrp?: number;
  @IsOptional() @IsString() categoryId?: string;
  @IsOptional() @IsString() color?: string;
  @IsOptional() @IsString() imageUrl?: string;
  @IsOptional() @IsString() fabric?: string;
  @IsOptional() @IsString() fit?: string;
  @IsOptional() @IsBoolean() isFeatured?: boolean;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class StockDto { @IsInt() @Min(0) stock!: number; }
export class CategoryDto { @IsString() @MinLength(2) name!: string; }
