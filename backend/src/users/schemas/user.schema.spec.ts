import { UserSchema } from './user.schema';

// Protege contra que alguien borre el select: false por accidente:
// sin él, GET /users/me, /auth/autorizar y /auth/refrescar volverían a exponer el hash.
describe('UserSchema', () => {
  it('el campo password está oculto por defecto en las consultas (select: false)', () => {
    const password = UserSchema.path('password');

    expect(password).toBeDefined();
    expect(password.options.select).toBe(false);
  });

  it('el campo password sigue siendo obligatorio', () => {
    expect(UserSchema.path('password').isRequired).toBe(true);
  });
});
