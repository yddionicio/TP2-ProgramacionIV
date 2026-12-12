import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { AUTOR_RESERVA, GuardadosService } from './guardados.service';
import { Publicacion } from './schemas/publicacion.schema';
import { Guardado } from './schemas/guardado.schema';
import { User } from '../users/schemas/user.schema';

// Ids válidos de 24 caracteres hexadecimales (como los de MongoDB)
const PUB_ID = '64b000000000000000000001';
const USER_ID = '64b0000000000000000000aa';

describe('GuardadosService', () => {
  let service: GuardadosService;

  // Modelos simulados: solo los métodos que usa el servicio
  const pubModel = {
    exists: jest.fn(),
    findByIdAndUpdate: jest.fn(),
    findOneAndUpdate: jest.fn(),
    findById: jest.fn(),
    collection: { name: 'publicacions' },
  };
  const guardadoModel = {
    create: jest.fn(),
    deleteOne: jest.fn(),
    find: jest.fn(),
    aggregate: jest.fn(),
  };
  const userModel = { collection: { name: 'users' } };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        GuardadosService,
        { provide: getModelToken(Publicacion.name), useValue: pubModel },
        { provide: getModelToken(Guardado.name), useValue: guardadoModel },
        { provide: getModelToken(User.name), useValue: userModel },
      ],
    }).compile();
    service = moduleRef.get(GuardadosService);
  });

  describe('guardar', () => {
    it('guarda la publicación y suma 1 al contador', async () => {
      pubModel.exists.mockResolvedValue({ _id: PUB_ID });
      guardadoModel.create.mockResolvedValue({});
      pubModel.findByIdAndUpdate.mockResolvedValue({ guardadosCount: 3 });

      const r = await service.guardar(PUB_ID, USER_ID);

      expect(r).toEqual({ guardada: true, guardadosCount: 3 });
      expect(pubModel.findByIdAndUpdate).toHaveBeenCalledWith(
        PUB_ID,
        { $inc: { guardadosCount: 1 } },
        { new: true },
      );
    });

    it('responde 409 si ya estaba guardada y NO toca el contador', async () => {
      pubModel.exists.mockResolvedValue({ _id: PUB_ID });
      guardadoModel.create.mockRejectedValue({ code: 11000 }); // error del índice único

      await expect(service.guardar(PUB_ID, USER_ID)).rejects.toThrow(ConflictException);
      await expect(service.guardar(PUB_ID, USER_ID)).rejects.toThrow('Ya guardaste esta publicación');
      expect(pubModel.findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it('responde 404 si la publicación no existe o está inactiva', async () => {
      pubModel.exists.mockResolvedValue(null); // el filtro { activa: true } no encontró nada

      await expect(service.guardar(PUB_ID, USER_ID)).rejects.toThrow(NotFoundException);
      expect(pubModel.exists).toHaveBeenCalledWith({ _id: PUB_ID, activa: true });
      expect(guardadoModel.create).not.toHaveBeenCalled();
    });

    it('propaga otros errores de la base de datos', async () => {
      pubModel.exists.mockResolvedValue({ _id: PUB_ID });
      guardadoModel.create.mockRejectedValue(new Error('se cayó Mongo'));

      await expect(service.guardar(PUB_ID, USER_ID)).rejects.toThrow('se cayó Mongo');
    });
  });

  describe('quitar', () => {
    it('quita el guardado y resta 1 sin dejar el contador negativo', async () => {
      guardadoModel.deleteOne.mockResolvedValue({ deletedCount: 1 });
      pubModel.findOneAndUpdate.mockResolvedValue({ guardadosCount: 2 });

      const r = await service.quitar(PUB_ID, USER_ID);

      expect(r).toEqual({ guardada: false, guardadosCount: 2 });
      expect(pubModel.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: PUB_ID, guardadosCount: { $gt: 0 } },
        { $inc: { guardadosCount: -1 } },
        { new: true },
      );
    });

    it('responde 400 si no estaba guardada y NO toca el contador', async () => {
      guardadoModel.deleteOne.mockResolvedValue({ deletedCount: 0 });

      await expect(service.quitar(PUB_ID, USER_ID)).rejects.toThrow(BadRequestException);
      await expect(service.quitar(PUB_ID, USER_ID)).rejects.toThrow(
        'Esta publicación no estaba en tus guardados',
      );
      expect(pubModel.findOneAndUpdate).not.toHaveBeenCalled();
    });
  });

  describe('cuales', () => {
    it('devuelve un Set con los ids guardados usando una sola consulta', async () => {
      const lean = jest.fn().mockResolvedValue([{ publicacion: { toString: () => PUB_ID } }]);
      const select = jest.fn().mockReturnValue({ lean });
      guardadoModel.find.mockReturnValue({ select });

      const r = await service.cuales(USER_ID, [PUB_ID, '64b000000000000000000002']);

      expect(r).toEqual(new Set([PUB_ID]));
      expect(guardadoModel.find).toHaveBeenCalledTimes(1);
    });

    it('con una lista vacía no consulta la base', async () => {
      const r = await service.cuales(USER_ID, []);
      expect(r.size).toBe(0);
      expect(guardadoModel.find).not.toHaveBeenCalled();
    });
  });

  describe('listarDelUsuario', () => {
    // Devuelve la etapa del pipeline que tiene la clave pedida (ej.: '$facet')
    const etapa = (clave: string) => {
      const pipeline = guardadoModel.aggregate.mock.calls[0][0] as Record<string, any>[];
      return pipeline.find((e) => clave in e)?.[clave];
    };

    const item = {
      _id: new Types.ObjectId(PUB_ID),
      titulo: 'Huerta en el balcón',
      mensaje: 'Cómo armarla con cajones',
      autor: { _id: new Types.ObjectId(USER_ID), nombreUsuario: 'ana', imagenPerfil: 'a.png' },
      activa: true,
    };

    it('devuelve items y total con la forma esperada', async () => {
      guardadoModel.aggregate.mockResolvedValue([{ items: [item], total: [{ n: 7 }] }]);

      const r = await service.listarDelUsuario(USER_ID, 0, 12);

      expect(r).toEqual({ items: [item], total: 7 });
    });

    it('sin resultados (rama total vacía) devuelve items [] y total 0', async () => {
      // Así responde $facet cuando no hay nada: $count no produce ningún documento
      guardadoModel.aggregate.mockResolvedValue([{ items: [], total: [] }]);

      const r = await service.listarDelUsuario(USER_ID, 0, 12);

      expect(r).toEqual({ items: [], total: 0 });
    });

    it('pasa offset y limit a $skip y $limit dentro de la rama items', async () => {
      guardadoModel.aggregate.mockResolvedValue([{ items: [], total: [] }]);

      await service.listarDelUsuario(USER_ID, 24, 6);

      const items = etapa('$facet').items as Record<string, any>[];
      expect(items[0]).toEqual({ $skip: 24 });
      expect(items[1]).toEqual({ $limit: 6 });
      expect(etapa('$facet').total).toEqual([{ $count: 'n' }]);
    });

    it('el $match recibe el usuario como ObjectId, no como string', async () => {
      guardadoModel.aggregate.mockResolvedValue([{ items: [], total: [] }]);

      await service.listarDelUsuario(USER_ID, 0, 12);

      const usuario = etapa('$match').usuario;
      expect(usuario).toBeInstanceOf(Types.ObjectId);
      expect(typeof usuario).not.toBe('string');
      expect(usuario.toString()).toBe(USER_ID);
    });

    it('descarta las inactivas y ordena lo último guardado primero, antes del $facet', async () => {
      guardadoModel.aggregate.mockResolvedValue([{ items: [], total: [] }]);

      await service.listarDelUsuario(USER_ID, 0, 12);

      const pipeline = guardadoModel.aggregate.mock.calls[0][0] as Record<string, any>[];
      const posFacet = pipeline.findIndex((e) => '$facet' in e);
      const posActiva = pipeline.findIndex((e) => e.$match?.['pub.activa'] === true);
      expect(posActiva).toBeGreaterThan(-1);
      expect(posActiva).toBeLessThan(posFacet); // se filtra ANTES de paginar
      expect(etapa('$sort')).toEqual({ createdAt: -1, _id: -1 });
      // Nombres de colección leídos de los modelos, no escritos a mano
      expect(etapa('$lookup').from).toBe('publicacions');
    });

    it('si el autor no existe, usa el autor de reserva con $ifNull', async () => {
      guardadoModel.aggregate.mockResolvedValue([{ items: [], total: [] }]);

      await service.listarDelUsuario(USER_ID, 0, 12);

      const items = etapa('$facet').items as Record<string, any>[];
      const lookupAutor = items.find((e) => '$lookup' in e)!.$lookup;
      expect(lookupAutor.from).toBe('users');

      const merge = items.find((e) => '$replaceRoot' in e)!.$replaceRoot.newRoot.$mergeObjects;
      expect(merge[1].autor).toEqual({
        $ifNull: [{ $arrayElemAt: ['$autorDoc', 0] }, AUTOR_RESERVA],
      });
      expect(AUTOR_RESERVA).toEqual({
        _id: null,
        nombreUsuario: 'Usuario eliminado',
        imagenPerfil: null,
      });
    });
  });
});
