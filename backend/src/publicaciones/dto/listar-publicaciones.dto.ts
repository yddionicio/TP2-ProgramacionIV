import { Type } from 'class-transformer';
import { IsIn, IsInt, IsMongoId, IsOptional, Max, Min } from 'class-validator';
import { ORDENAMIENTOS } from '../ordenamientos';
import type { Orden } from '../ordenamientos';

export class ListarPublicacionesDto {
  // Las opciones salen de ORDENAMIENTOS: no se escriben a mano en dos lugares
  @IsOptional() @IsIn(Object.keys(ORDENAMIENTOS)) orden: Orden = 'fecha';
  @IsOptional() @IsMongoId() usuario?: string;
  @IsOptional() @IsIn(['idea', 'proyecto', 'consejo', 'solucion']) categoria?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) offset: number = 0;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit: number = 12;
}
