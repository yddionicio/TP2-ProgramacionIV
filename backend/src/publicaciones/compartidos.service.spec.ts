import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { CompartidosService } from './compartidos.service';
import { Publicacion } from './schemas/publicacion.schema';
import { Compartido } from './schemas/compartido.schema';
import { User } from '../users/schemas/user.schema';

// Ids válidos de 24 caracteres hexadecimales (como los de MongoDB)
const PUB_ID = '64b000000000000000000001';
const DE_ID = '64b0000000000000000000aa'; // quien comparte (viene del token)
const PARA_ID = '64b0000000000000000000bb'; // destinatario (viene del body)

describe('CompartidosService', () => {
  let service: CompartidosService;

  // Modelos simulados: solo los métodos que usa el servicio
  const pubModel = { exists: jest.fn(), findByIdAndUpdate: jest.fn() };
  const compartidoModel = { create: jest.fn() };
  const userModel = { exists: jest.fn() };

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
});
