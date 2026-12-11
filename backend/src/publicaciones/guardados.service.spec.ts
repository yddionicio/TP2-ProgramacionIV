import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { GuardadosService } from './guardados.service';
import { Publicacion } from './schemas/publicacion.schema';
import { Guardado } from './schemas/guardado.schema';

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
  };
  const guardadoModel = {
    create: jest.fn(),
    deleteOne: jest.fn(),
    find: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        GuardadosService,
        { provide: getModelToken(Publicacion.name), useValue: pubModel },
        { provide: getModelToken(Guardado.name), useValue: guardadoModel },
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
});
