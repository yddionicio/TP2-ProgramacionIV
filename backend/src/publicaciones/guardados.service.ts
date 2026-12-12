import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Publicacion, PublicacionDocument } from './schemas/publicacion.schema';
import { Guardado, GuardadoDocument } from './schemas/guardado.schema';
import { User, UserDocument } from '../users/schemas/user.schema';

// Si el autor de una publicación guardada ya no existe, el front recibe esto (nunca "autor" vacío)
export const AUTOR_RESERVA = { _id: null, nombreUsuario: 'Usuario eliminado', imagenPerfil: null };

// Forma de cada ítem: los campos de la publicación, con "autor" poblado (igual que GET /publicaciones)
export type PublicacionGuardada = Omit<Publicacion, 'autor'> & {
  _id: Types.ObjectId;
  autor: { _id: Types.ObjectId | null; nombreUsuario: string; imagenPerfil: string | null };
  createdAt?: Date;
  updatedAt?: Date;
};

// Lo que devuelve el $facet: un documento con las dos ramas
interface ResultadoFacet {
  items: PublicacionGuardada[];
  total: { n: number }[];
}

// Ojo: este servicio usa solo los MODELOS, nunca PublicacionesService.
// Así PublicacionesService puede depender de él sin formar una dependencia circular.
@Injectable()
export class GuardadosService {
  constructor(
    @InjectModel(Publicacion.name) private readonly pubModel: Model<PublicacionDocument>,
    @InjectModel(Guardado.name) private readonly guardadoModel: Model<GuardadoDocument>,
    @InjectModel(User.name) private readonly userModel: Model<UserDocument>,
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

  // Las publicaciones que guardó el usuario, lo último guardado primero, paginadas.
  // Una sola aggregation: filtra, une con publicaciones, descarta las inactivas y pagina
  // TODO dentro de la base. Devuelve los ítems con la misma forma que GET /publicaciones.
  async listarDelUsuario(usuarioId: string, offset: number, limit: number) {
    const [resultado] = await this.guardadoModel.aggregate<ResultadoFacet>([
      // Las aggregations NO convierten strings a ObjectId: hay que hacerlo a mano
      { $match: { usuario: new Types.ObjectId(usuarioId) } },
      // Usa el índice { usuario: 1, createdAt: -1 }; _id desempata para que el orden sea estable
      { $sort: { createdAt: -1, _id: -1 } },
      {
        $lookup: {
          from: this.pubModel.collection.name,
          localField: 'publicacion',
          foreignField: '_id',
          as: 'pub',
        },
      },
      { $unwind: '$pub' }, // si la publicación ya no existe, el guardado se descarta
      { $match: { 'pub.activa': true } }, // descartar las dadas de baja ANTES de paginar
      {
        $facet: {
          items: [
            { $skip: offset },
            { $limit: limit },
            // Recién ahora buscamos los autores: solo de los ítems de esta página
            {
              $lookup: {
                from: this.userModel.collection.name,
                localField: 'pub.autor',
                foreignField: '_id',
                pipeline: [{ $project: { _id: 1, nombreUsuario: 1, imagenPerfil: 1 } }],
                as: 'autorDoc',
              },
            },
            // El ítem pasa a ser la publicación, con "autor" poblado (o el de reserva)
            {
              $replaceRoot: {
                newRoot: {
                  $mergeObjects: [
                    '$pub',
                    { autor: { $ifNull: [{ $arrayElemAt: ['$autorDoc', 0] }, AUTOR_RESERVA] } },
                  ],
                },
              },
            },
          ],
          total: [{ $count: 'n' }],
        },
      },
    ]);

    return {
      items: resultado?.items ?? [],
      // Sin resultados, $count devuelve [] (no [{ n: 0 }]): por eso el ?? 0
      total: resultado?.total[0]?.n ?? 0,
    };
  }
}
