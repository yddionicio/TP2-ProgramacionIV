import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

// Parámetros de la URL de GET /publicaciones/guardadas.
// Llegan como texto (?offset=12), por eso @Type los convierte a número antes de validar.
export class ListarGuardadasDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset: number = 0;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit: number = 12;
}
