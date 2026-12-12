import { IsMongoId } from 'class-validator';

// Body de POST /publicaciones/:id/compartir.
// Solo viene el DESTINATARIO: quien comparte sale siempre del token, nunca del body.
export class CompartirPublicacionDto {
  @IsMongoId({ message: 'El destinatario no es válido' })
  destinatarioId: string;
}
