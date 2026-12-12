import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { CompartidosService } from './compartidos.service';
import { Publicacion } from './schemas/publicacion.schema';
import { Compartido } from './schemas/compartido.schema';
import { User } from '../users/schemas/user.schema';
import { Types } from 'mongoose';
import { AUTOR_RESERVA } from './guardados.service';

// Ids válidos de 24 caracteres hexadecimales (como los de MongoDB)
const PUB_ID = '64b000000000000000000001';
const DE_ID = '64b0000000000000000000aa'; // quien comparte (viene del token)
const PARA_ID = '64b0000000000000000000bb'; // destinatario (viene del body)

describe('CompartidosService', () => {
  let service: CompartidosService;

  // Modelos simulados: solo los métodos que usa el servicio
  const pubModel = {
    exists: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    collection: { name: 'publicacions' },
  };
  const compartidoModel = { create: jest.fn(), aggregate: jest.fn() };
  const userModel = { exists: jest.fn(), find: jest.fn(), collection: { name: 'users' } };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        CompartidosService,
        { provide: getModelToken(Publicacion.name), useValue: pubModel },
        { provide: getModelToken(Compartido.name), useValue: compartidoModel },
        { provide: getModelToken(User.name), useValue: userModel },
      ],
    }).compile();
    service = moduleRef.get(CompartidosService);
  });

  // Deja todo "en verde": la publicación y el destinatario existen
  const todoExiste = () => {
    pubModel.exists.mockResolvedValue({ _id: PUB_ID });
    userModel.exists.mockResolvedValue({ _id: PARA_ID });
  };

  it('comparte bien: inserta PRIMERO y recién después suma 1 al contador', async () => {
    todoExiste();
    compartidoModel.create.mockResolvedValue({});
    pubModel.findByIdAndUpdate.mockResolvedValue({ compartidosCount: 4 });

    const r = await service.compartir(PUB_ID, DE_ID, PARA_ID);

    expect(r).toEqual({ compartida: true, compartidosCount: 4 });
    expect(pubModel.findByIdAndUpdate).toHaveBeenCalledWith(
      PUB_ID,
      { $inc: { compartidosCount: 1 } },
      { new: true },
    );
    // El orden importa: el número de llamada del insert es MENOR que el del $inc
    const ordenInsert = compartidoModel.create.mock.invocationCallOrder[0];
    const ordenContador = pubModel.findByIdAndUpdate.mock.invocationCallOrder[0];
    expect(ordenInsert).toBeLessThan(ordenContador);
    // Se guardan las tres referencias como ObjectId
    const doc = compartidoModel.create.mock.calls[0][0];
    expect(doc.de.toString()).toBe(DE_ID);
    expect(doc.para.toString()).toBe(PARA_ID);
    expect(doc.publicacion.toString()).toBe(PUB_ID);
  });

  it('compartirse a uno mismo responde 400 y no consulta nada', async () => {
    await expect(service.compartir(PUB_ID, DE_ID, DE_ID)).rejects.toThrow(BadRequestException);
    await expect(service.compartir(PUB_ID, DE_ID, DE_ID)).rejects.toThrow(
      'No podés compartirte una publicación a vos mismo/a',
    );
    expect(pubModel.exists).not.toHaveBeenCalled();
    expect(compartidoModel.create).not.toHaveBeenCalled();
  });

  it('publicación inexistente o inactiva responde 404', async () => {
    pubModel.exists.mockResolvedValue(null); // el filtro { activa: true } no encontró nada

    await expect(service.compartir(PUB_ID, DE_ID, PARA_ID)).rejects.toThrow(
      new NotFoundException('La publicación no existe'),
    );
    expect(pubModel.exists).toHaveBeenCalledWith({ _id: PUB_ID, activa: true });
    expect(compartidoModel.create).not.toHaveBeenCalled();
  });

  it('destinatario inexistente o deshabilitado responde 404', async () => {
    pubModel.exists.mockResolvedValue({ _id: PUB_ID });
    userModel.exists.mockResolvedValue(null);

    await expect(service.compartir(PUB_ID, DE_ID, PARA_ID)).rejects.toThrow(
      new NotFoundException('El usuario no existe o no está disponible'),
    );
    // Se pide que esté habilitado, no solo que exista
    expect(userModel.exists).toHaveBeenCalledWith({ _id: PARA_ID, activo: { $ne: false } });
    expect(compartidoModel.create).not.toHaveBeenCalled();
  });

  it('duplicado responde 409 y el contador NO se toca', async () => {
    todoExiste();
    compartidoModel.create.mockRejectedValue({ code: 11000 }); // error del índice único

    await expect(service.compartir(PUB_ID, DE_ID, PARA_ID)).rejects.toThrow(
      new ConflictException('Ya compartiste esta publicación con ese usuario'),
    );
    expect(pubModel.findByIdAndUpdate).not.toHaveBeenCalled();
  });

  it('otros errores de la base se propagan y el contador NO se toca', async () => {
    todoExiste();
    compartidoModel.create.mockRejectedValue(new Error('se cayó Mongo'));

    await expect(service.compartir(PUB_ID, DE_ID, PARA_ID)).rejects.toThrow('se cayó Mongo');
    expect(pubModel.findByIdAndUpdate).not.toHaveBeenCalled();
  });

  describe('listarRecibidos', () => {
    const ANA = new Types.ObjectId('64b0000000000000000000a1');
    const LUIS = new Types.ObjectId('64b0000000000000000000a2');
    const BORRADO = new Types.ObjectId('64b0000000000000000000a3'); // ya no existe en users
    const FECHA_1 = new Date('2026-12-10T10:00:00Z');
    const FECHA_2 = new Date('2026-12-09T10:00:00Z');

    // Un ítem tal como sale de la aggregation: compartidoPor todavía con ids
    const crudo = (id: string, remitentes: Types.ObjectId[]) => ({
      _id: new Types.ObjectId(id),
      titulo: 'Huerta en el balcón',
      mensaje: 'Cómo armarla',
      autor: { _id: new Types.ObjectId(DE_ID), nombreUsuario: 'autora', imagenPerfil: 'x.png' },
      activa: true,
      compartidoPor: remitentes.map((usuario, i) => ({ usuario, fecha: i === 0 ? FECHA_1 : FECHA_2 })),
      totalCompartidores: remitentes.length,
    });

    // Cadena simulada de userModel.find().select().lean()
    const usersSelect = jest.fn();
    const usersLean = jest.fn();

    beforeEach(() => {
      userModel.find.mockReturnValue({ select: usersSelect });
      usersSelect.mockReturnValue({ lean: usersLean });
      usersLean.mockResolvedValue([
        { _id: ANA, nombreUsuario: 'ana', imagenPerfil: 'ana.png' },
        { _id: LUIS, nombreUsuario: 'luis' }, // sin imagen
      ]);
    });

    const pipeline = () => compartidoModel.aggregate.mock.calls[0][0] as Record<string, any>[];
    const etapa = (clave: string) => pipeline().find((e) => clave in e)?.[clave];

    it('devuelve items y total con la forma esperada (remitentes con sus datos públicos)', async () => {
      compartidoModel.aggregate.mockResolvedValue([
        { items: [crudo(PUB_ID, [ANA, LUIS])], total: [{ n: 4 }] },
      ]);

      const r = await service.listarRecibidos(PARA_ID, 0, 12);

      expect(r.total).toBe(4);
      expect(r.items).toHaveLength(1);
      expect(r.items[0].titulo).toBe('Huerta en el balcón');
      expect(r.items[0].totalCompartidores).toBe(2);
      expect(r.items[0].compartidoPor).toEqual([
        { usuario: { _id: ANA, nombreUsuario: 'ana', imagenPerfil: 'ana.png' }, fecha: FECHA_1 },
        { usuario: { _id: LUIS, nombreUsuario: 'luis', imagenPerfil: null }, fecha: FECHA_2 },
      ]);
    });

    it('sin resultados devuelve items [] y total 0, y NO consulta usuarios', async () => {
      compartidoModel.aggregate.mockResolvedValue([{ items: [], total: [] }]);

      const r = await service.listarRecibidos(PARA_ID, 0, 12);

      expect(r).toEqual({ items: [], total: 0 });
      expect(userModel.find).not.toHaveBeenCalled();
    });

    it('el $match recibe el destinatario como Types.ObjectId, no como string', async () => {
      compartidoModel.aggregate.mockResolvedValue([{ items: [], total: [] }]);

      await service.listarRecibidos(PARA_ID, 0, 12);

      const para = pipeline()[0].$match.para;
      expect(para).toBeInstanceOf(Types.ObjectId);
      expect(para.toString()).toBe(PARA_ID);
    });

    it('agrupa con $push y vuelve a ordenar ANTES del $lookup a publicaciones', async () => {
      compartidoModel.aggregate.mockResolvedValue([{ items: [], total: [] }]);

      await service.listarRecibidos(PARA_ID, 0, 12);

      const p = pipeline();
      const posPrimerSort = p.findIndex((e) => '$sort' in e);
      const posGroup = p.findIndex((e) => '$group' in e);
      const posSegundoSort = p.findIndex((e, i) => '$sort' in e && i > posGroup);
      const posLookupPub = p.findIndex((e) => e.$lookup?.from === 'publicacions');
      const posActiva = p.findIndex((e) => e.$match?.['pub.activa'] === true);
      const posFacet = p.findIndex((e) => '$facet' in e);

      // sort → group → sort → lookup → filtro activa → facet
      expect(posPrimerSort).toBeLessThan(posGroup);
      expect(posGroup).toBeLessThan(posSegundoSort);
      expect(posSegundoSort).toBeLessThan(posLookupPub);
      expect(posLookupPub).toBeLessThan(posActiva);
      expect(posActiva).toBeLessThan(posFacet);

      expect(p[posPrimerSort].$sort).toEqual({ createdAt: -1, _id: -1 });
      expect(etapa('$group')).toEqual({
        _id: '$publicacion',
        ultimaFecha: { $max: '$createdAt' },
        compartidoPor: { $push: { usuario: '$de', fecha: '$createdAt' } },
      });
      expect(p[posSegundoSort].$sort).toEqual({ ultimaFecha: -1, _id: -1 });
      // total de compartidores y solo los 5 más recientes
      expect(etapa('$addFields')).toEqual({
        totalCompartidores: { $size: '$compartidoPor' },
        compartidoPor: { $slice: ['$compartidoPor', 5] },
      });
    });

    it('el autor de la publicación usa el autor de reserva con $ifNull', async () => {
      compartidoModel.aggregate.mockResolvedValue([{ items: [], total: [] }]);

      await service.listarRecibidos(PARA_ID, 0, 12);

      const items = etapa('$facet').items as Record<string, any>[];
      expect(items.find((e) => '$lookup' in e)!.$lookup.from).toBe('users');
      expect(items.find((e) => '$unwind' in e)!.$unwind).toEqual({
        path: '$autorDoc',
        preserveNullAndEmptyArrays: true,
      });
      const merge = items.find((e) => '$replaceRoot' in e)!.$replaceRoot.newRoot.$mergeObjects;
      expect(merge[1].autor).toEqual({ $ifNull: ['$autorDoc', AUTOR_RESERVA] });
    });

    it('resuelve TODOS los remitentes de la página con UNA sola consulta $in (sin repetir ids)', async () => {
      compartidoModel.aggregate.mockResolvedValue([
        {
          items: [crudo(PUB_ID, [ANA, LUIS]), crudo('64b000000000000000000002', [ANA])],
          total: [{ n: 2 }],
        },
      ]);

      await service.listarRecibidos(PARA_ID, 0, 12);

      expect(userModel.find).toHaveBeenCalledTimes(1);
      const ids = userModel.find.mock.calls[0][0]._id.$in.map(String);
      expect(ids.sort()).toEqual([ANA.toString(), LUIS.toString()].sort()); // ana una sola vez
      expect(usersSelect).toHaveBeenCalledWith('_id nombreUsuario imagenPerfil');
    });

    it('reemplaza por "Usuario eliminado" cuando un remitente ya no existe', async () => {
      compartidoModel.aggregate.mockResolvedValue([
        { items: [crudo(PUB_ID, [BORRADO, ANA])], total: [{ n: 1 }] },
      ]);

      const r = await service.listarRecibidos(PARA_ID, 0, 12);

      expect(r.items[0].compartidoPor[0]).toEqual({
        usuario: { _id: null, nombreUsuario: 'Usuario eliminado', imagenPerfil: null },
        fecha: FECHA_1,
      });
      expect(r.items[0].compartidoPor[1].usuario.nombreUsuario).toBe('ana');
    });

    it('pasa offset y limit a $skip y $limit, y cuenta publicaciones en "total"', async () => {
      compartidoModel.aggregate.mockResolvedValue([{ items: [], total: [] }]);

      await service.listarRecibidos(PARA_ID, 24, 6);

      const facet = etapa('$facet');
      expect(facet.items[0]).toEqual({ $skip: 24 });
      expect(facet.items[1]).toEqual({ $limit: 6 });
      expect(facet.total).toEqual([{ $count: 'n' }]);
    });
  });
});
