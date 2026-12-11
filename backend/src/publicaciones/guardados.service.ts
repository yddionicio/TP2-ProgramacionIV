import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Publicacion, PublicacionDocument } from './schemas/publicacion.schema';
import { Guardado, GuardadoDocument } from './schemas/guardado.schema';

// Ojo: este servicio usa solo los MODELOS, nunca PublicacionesService.
// Así PublicacionesService puede depender de él sin formar una dependencia circular.
@Injectable()
export class GuardadosService {
  constructor(
    @InjectModel(Publicacion.name) private readonly pubModel: Model<PublicacionDocument>,
    @InjectModel(Guardado.name) private readonly guardadoModel: Model<GuardadoDocument>,
  ) {}

  async guardar(publicacionId: string, usuarioId: string) {
    const existe = await this.pubModel.exists({ _id: publicacionId, activa: true });
    if (!existe) throw new NotFoundException('La publicación no existe'); // 404

    // 1° insertamos: si el índice único detecta un duplicado, el contador NO se toca
    try {
      await this.guardadoModel.create({
        usuario: new Types.ObjectId(usuarioId),
        publicacion: new Types.ObjectId(publicacionId),
      });
    } catch (e: any) {
      // 11000 = el índice único detectó un duplicado
      if (e?.code === 11000) throw new ConflictException('Ya guardaste esta publicación'); // 409
      throw e;
    }

    // 2° recién ahora sumamos 1 al contador
    const pub = await this.pubModel.findByIdAndUpdate(
      publicacionId,
      { $inc: { guardadosCount: 1 } },
      { new: true },
    );
    return { guardada: true, guardadosCount: pub?.guardadosCount ?? 0 };
  }

  async quitar(publicacionId: string, usuarioId: string) {
    // 1° borramos: si no había nada que borrar, el contador NO se toca
    const r = await this.guardadoModel.deleteOne({
      usuario: new Types.ObjectId(usuarioId),
      publicacion: new Types.ObjectId(publicacionId),
    });
    if (r.deletedCount === 0) {
      throw new BadRequestException('Esta publicación no estaba en tus guardados'); // 400
    }

    // 2° restamos 1, solo si el contador es mayor que 0 (nunca queda negativo)
    const pub =
      (await this.pubModel.findOneAndUpdate(
        { _id: publicacionId, guardadosCount: { $gt: 0 } },
        { $inc: { guardadosCount: -1 } },
        { new: true },
      )) ?? (await this.pubModel.findById(publicacionId)); // ya estaba en 0: leemos el valor actual
    return { guardada: false, guardadosCount: pub?.guardadosCount ?? 0 };
  }

  // De una lista de ids de publicaciones, cuáles guardó este usuario. UNA sola consulta con $in.
  async cuales(usuarioId: string, ids: (string | Types.ObjectId)[]): Promise<Set<string>> {
    if (ids.length === 0) return new Set();
    const guardados = await this.guardadoModel
      .find({ usuario: new Types.ObjectId(usuarioId), publicacion: { $in: ids } })
      .select('publicacion')
      .lean();
    return new Set(guardados.map((g) => g.publicacion.toString()));
  }
}
