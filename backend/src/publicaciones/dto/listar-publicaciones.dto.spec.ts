// Los decoradores (@Type) guardan "metadatos" con esta librería. En la app la carga Nest;
// este test no usa Nest, así que la cargamos a mano (ya es dependencia del proyecto).
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { ListarPublicacionesDto } from './listar-publicaciones.dto';

// Hace lo mismo que el ValidationPipe global (transform: true): convierte el query a la
// clase del DTO (aplicando los valores por defecto) y lo valida
async function validar(query: Record<string, unknown>) {
  const dto = plainToInstance(ListarPublicacionesDto, query);
  const errores = await validate(dto);
  return { dto, errores };
}

describe('ListarPublicacionesDto', () => {
  it.each(['fecha', 'likes', 'guardados', 'compartidos'])('acepta orden "%s"', async (orden) => {
    const { errores } = await validar({ orden });
    expect(errores).toHaveLength(0);
  });

  it('rechaza un orden inválido (el controlador responde 400)', async () => {
    const { errores } = await validar({ orden: 'popularidad' });

    expect(errores).toHaveLength(1);
    expect(errores[0].property).toBe('orden');
    expect(errores[0].constraints).toHaveProperty('isIn');
  });

  it('sin el parámetro, el orden por defecto es "fecha"', async () => {
    const { dto, errores } = await validar({});

    expect(errores).toHaveLength(0);
    expect(dto.orden).toBe('fecha');
  });
});
