import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Publicacion, PublicacionDocument } from './schemas/publicacion.schema';
import { Compartido, CompartidoDocument } from './schemas/compartido.schema';
import { User, UserDocument } from '../users/schemas/user.schema';

// Ojo: este servicio usa solo los MODELOS, nunca PublicacionesService ni UsersService.
// Así ningún servicio depende "en círculo" de otro.
@Injectable()
export class CompartidosService {
  constructor(
    @InjectModel(Publicacion.name) private readonly pubModel: Model<PublicacionDocument>,
    @InjectModel(Compartido.name) private readonly compartidoModel: Model<CompartidoDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
  ) {}

  // deId sale del TOKEN (quién comparte); paraId sale del body (a quién se le comparte)
  async compartir(publicacionId: string, deId: string, paraId: string) {
    // 1) No tiene sentido compartirse algo a uno mismo
    if (deId === paraId) {
      throw new BadRequestException('No podés compartirte una publicación a vos mismo/a'); // 400
    }

    // 2) La publicación tiene que existir y estar activa (no dada de baja)
    const existePub = await this.pubModel.exists({ _id: publicacionId, activa: true });
    if (!existePub) throw new NotFoundException('La publicación no existe'); // 404

    // 3) El destinatario tiene que existir y estar habilitado.
    //    { $ne: false } también acepta usuarios viejos que no tengan el campo "activo".
    const existeDestinatario = await this.userModel.exists({ _id: paraId, activo: { $ne: false } });
    if (!existeDestinatario) {
      throw new NotFoundException('El usuario no existe o no está disponible'); // 404
    }

    // 4) Insertamos PRIMERO: si el índice único detecta un duplicado, el contador NO se toca
    try {
      await this.compartidoModel.create({
        de: new Types.ObjectId(deId),
        para: new Types.ObjectId(paraId),
        publicacion: new Types.ObjectId(publicacionId),
      });
    } catch (e: any) {
      // 11000 = el índice único detectó un duplicado
      if (e?.code === 11000) {
        throw new ConflictException('Ya compartiste esta publicación con ese usuario'); // 409
      }
      throw e; // cualquier otro error se propaga
    }

    // 5) Recién ahora sumamos 1 al contador
    const pub = await this.pubModel.findByIdAndUpdate(
      publicacionId,
      { $inc: { compartidosCount: 1 } },
      { new: true },
    );
    return { compartida: true, compartidosCount: pub?.compartidosCount ?? 0 };
  }
}
