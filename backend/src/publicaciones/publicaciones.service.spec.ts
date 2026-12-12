import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { PublicacionesService } from './publicaciones.service';
import { GuardadosService } from './guardados.service';
import { CompartidosService } from './compartidos.service';
import { Publicacion } from './schemas/publicacion.schema';
import { Like } from './schemas/like.schema';
import { User } from '../users/schemas/user.schema';
import { CloudinaryService } from '../common/cloudinary/cloudinary.service';

const USER_ID = '64b0000000000000000000aa';
const ID_1 = new Types.ObjectId('64b000000000000000000001');
const ID_2 = new Types.ObjectId('64b000000000000000000002');
const AUTOR = { _id: new Types.ObjectId('64b0000000000000000000cc'), nombreUsuario: 'ana', imagenPerfil: 'a.png' };

// Dos ítems tal como salen de la aggregation: uno "viejo" sin contadores ni categoría,
// y otro completo. Sirven para ver que se completan los valores por defecto.
const itemViejo = { _id: ID_1, titulo: 'Vieja', mensaje: 'm', autor: AUTOR, likesCount: 2, activa: true };
const itemCompleto = {
  _id: ID_2,
  titulo: 'Nueva',
  mensaje: 'm',
  autor: AUTOR,
  categoria: 'proyecto',
  likesCount: 7,
  comentariosCount: 3,
  guardadosCount: 5,
  compartidosCount: 1,
  activa: true,
};

describe('PublicacionesService', () => {
  let service: PublicacionesService;

  // Cadena simulada de likeModel.find().select().lean()
  const likesLean = jest.fn();
  const likeModel = { find: jest.fn(() => ({ select: () => ({ lean: likesLean }) })) };
  const guardados = { listarDelUsuario: jest.fn(), cuales: jest.fn() };
  const compartidos = { listarRecibidos: jest.fn() };

  beforeEach(async () => {
    jest.clearAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        PublicacionesService,
        { provide: getModelToken(Publicacion.name), useValue: {} },
        { provide: getModelToken(Like.name), useValue: likeModel },
        { provide: getModelToken(User.name), useValue: {} },
        { provide: CloudinaryService, useValue: {} },
        { provide: GuardadosService, useValue: guardados },
        { provide: CompartidosService, useValue: compartidos },
      ],
    }).compile();
    service = moduleRef.get(PublicacionesService);
  });

  describe('listarGuardadas', () => {
    it('completa meGusta, marca todas como guardadas y aplica los valores por defecto', async () => {
      guardados.listarDelUsuario.mockResolvedValue({ items: [itemViejo, itemCompleto], total: 9 });
      likesLean.mockResolvedValue([{ publicacion: ID_2 }]); // el usuario likeó solo la segunda
      guardados.cuales.mockResolvedValue(new Set()); // da igual: en Guardados todas están guardadas

      const r = await service.listarGuardadas(USER_ID, 12, 12);

      expect(guardados.listarDelUsuario).toHaveBeenCalledWith(USER_ID, 12, 12);
      expect(r).toEqual({
        items: [
          {
            ...itemViejo,
            categoria: 'idea',
            comentariosCount: 0,
            guardadosCount: 0,
            compartidosCount: 0,
            meGusta: false,
            guardada: true,
          },
          { ...itemCompleto, meGusta: true, guardada: true },
        ],
        total: 9,
        offset: 12,
        limit: 12,
      });
    });

    it('sin ítems devuelve una lista vacía con el total', async () => {
      guardados.listarDelUsuario.mockResolvedValue({ items: [], total: 0 });
      likesLean.mockResolvedValue([]);
      guardados.cuales.mockResolvedValue(new Set());

      const r = await service.listarGuardadas(USER_ID, 0, 12);

      expect(r).toEqual({ items: [], total: 0, offset: 0, limit: 12 });
    });
  });

  describe('listarCompartidas', () => {
    const extra = {
      compartidoPor: [{ usuario: { _id: null, nombreUsuario: 'Usuario eliminado', imagenPerfil: null }, fecha: new Date() }],
      totalCompartidores: 1,
    };

    it('completa meGusta y la guardada REAL, aplica los valores por defecto y conserva compartidoPor', async () => {
      compartidos.listarRecibidos.mockResolvedValue({
        items: [
          { ...itemViejo, ...extra },
          { ...itemCompleto, ...extra },
        ],
        total: 2,
      });
      likesLean.mockResolvedValue([{ publicacion: ID_1 }]); // likeó la primera
      guardados.cuales.mockResolvedValue(new Set([ID_2.toString()])); // guardó solo la segunda

      const r = await service.listarCompartidas(USER_ID, 0, 6);

      expect(compartidos.listarRecibidos).toHaveBeenCalledWith(USER_ID, 0, 6);
      expect(r).toEqual({
        items: [
          {
            ...itemViejo,
            ...extra,
            categoria: 'idea',
            comentariosCount: 0,
            guardadosCount: 0,
            compartidosCount: 0,
            meGusta: true,
            guardada: false, // a diferencia de Guardados, no se asume
          },
          { ...itemCompleto, ...extra, meGusta: false, guardada: true },
        ],
        total: 2,
        offset: 0,
        limit: 6,
      });
    });
  });
});
