import { Types } from 'mongoose';
import { escaparRegex, UsersService } from './users.service';

const YO_ID = '64b0000000000000000000aa'; // el usuario que busca (viene del token)

describe('UsersService.buscar', () => {
  // Cadena simulada de Mongoose: find().select().sort().limit().lean()
  const consulta = {
    select: jest.fn(),
    sort: jest.fn(),
    limit: jest.fn(),
    lean: jest.fn(),
  };
  const model = { find: jest.fn() };
  let service: UsersService;

  beforeEach(() => {
    jest.resetAllMocks();
    model.find.mockReturnValue(consulta);
    consulta.select.mockReturnValue(consulta);
    consulta.sort.mockReturnValue(consulta);
    consulta.limit.mockReturnValue(consulta);
    consulta.lean.mockResolvedValue([]);
    // Se construye a mano: buscar() no usa Cloudinary y así no se ejecuta onModuleInit
    service = new UsersService(model as any, {} as any);
  });

  const filtroUsado = () => model.find.mock.calls[0][0];

  it('escapa los caracteres especiales de la expresión regular', async () => {
    await service.buscar('a.b*(c)', 8, YO_ID);

    expect(filtroUsado().nombreUsuario).toEqual({
      $regex: '^a\\.b\\*\\(c\\)',
      $options: 'i',
    });
  });

  it('".*" se busca como texto literal, no como "traer todo"', () => {
    const regex = new RegExp(`^${escaparRegex('.*')}`, 'i');
    expect(regex.test('.*raro')).toBe(true);
    expect(regex.test('cualquiera')).toBe(false);
  });

  it('busca por prefijo y sin distinguir mayúsculas', () => {
    const regex = new RegExp(`^${escaparRegex('an')}`, 'i');
    expect(regex.test('Ana')).toBe(true);
    expect(regex.test('ANDRES')).toBe(true);
    expect(regex.test('juana')).toBe(false); // contiene "an" pero no EMPIEZA con "an"
  });

  it('excluye al propio usuario y a los inactivos', async () => {
    await service.buscar('an', 8, YO_ID);

    const filtro = filtroUsado();
    expect(filtro._id.$ne).toBeInstanceOf(Types.ObjectId);
    expect(filtro._id.$ne.toString()).toBe(YO_ID);
    expect(filtro.activo).toEqual({ $ne: false });
  });

  it('proyecta solo los campos permitidos (sin correo ni datos personales)', async () => {
    await service.buscar('an', 8, YO_ID);

    const campos: string = consulta.select.mock.calls[0][0];
    expect(campos.split(' ').sort()).toEqual(['_id', 'imagenPerfil', 'nombreUsuario']);
    for (const prohibido of ['correo', 'nombre', 'apellido', 'perfil', 'password']) {
      expect(campos.split(' ')).not.toContain(prohibido);
    }
  });

  it('ordena alfabéticamente y respeta el limit', async () => {
    await service.buscar('an', 3, YO_ID);

    expect(consulta.sort).toHaveBeenCalledWith({ nombreUsuario: 1 });
    expect(consulta.limit).toHaveBeenCalledWith(3);
  });
});
