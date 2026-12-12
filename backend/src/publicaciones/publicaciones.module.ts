import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { CloudinaryModule } from '../common/cloudinary/cloudinary.module';
import { AuthModule } from '../auth/auth.module';
import { PublicacionesController } from './publicaciones.controller';
import { PublicacionesService } from './publicaciones.service';
import { ComentariosController } from './comentarios.controller';
import { ComentariosService } from './comentarios.service';
import { EstadisticasController } from './estadisticas.controller';
import { EstadisticasService } from './estadisticas.service';
import { GuardadosService } from './guardados.service';
import { CompartidosService } from './compartidos.service';
import { Publicacion, PublicacionSchema } from './schemas/publicacion.schema';
import { Like, LikeSchema } from './schemas/like.schema';
import { Comentario, ComentarioSchema } from './schemas/comentario.schema';
import { Guardado, GuardadoSchema } from './schemas/guardado.schema';
import { Compartido, CompartidoSchema } from './schemas/compartido.schema';
import { User, UserSchema } from '../users/schemas/user.schema';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Publicacion.name, schema: PublicacionSchema },
      { name: Like.name, schema: LikeSchema },
      { name: Comentario.name, schema: ComentarioSchema },
      { name: Guardado.name, schema: GuardadoSchema },
      { name: Compartido.name, schema: CompartidoSchema },
      { name: User.name, schema: UserSchema },
    ]),
    CloudinaryModule,
    AuthModule,
  ],
  controllers: [
    PublicacionesController,
    ComentariosController,
    EstadisticasController,
  ],
  providers: [
    PublicacionesService,
    ComentariosService,
    EstadisticasService,
    GuardadosService,
    CompartidosService,
  ],
  exports: [
    PublicacionesService,
    ComentariosService,
    EstadisticasService,
  ],
})
export class PublicacionesModule {}
