import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

// Paginación común para los listados del usuario (GET /publicaciones/guardadas y /compartidas).
// Llegan como texto (?offset=12), por eso @Type los convierte a número antes de validar.
export class PaginacionDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset: number = 0;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit: number = 12;
}
