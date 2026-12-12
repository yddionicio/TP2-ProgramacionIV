import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, IsString, Length, Max, Min } from 'class-validator';

// Parámetros de la URL de GET /users/buscar?q=...&limit=...
export class BuscarUsuariosDto {
  // Se recortan los espacios ANTES de validar: "  a " no cuenta como 2 letras
  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString({ message: 'La búsqueda debe ser un texto' })
  @Length(2, 30, { message: 'La búsqueda debe tener entre 2 y 30 caracteres' })
  q: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(10)
  limit: number = 8;
}
