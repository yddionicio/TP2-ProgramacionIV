import { Body, Controller, Delete, Get, HttpCode, Param, Post, Query, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '../auth/auth.guard';
import { UsuarioActual, UsuarioToken } from '../auth/usuario-actual.decorator';
import { perfilUpload } from '../common/multer.config';
import { ParseObjectIdPipe } from '../common/pipes/parse-object-id.pipe';
import { CrearPublicacionDto } from './dto/crear-publicacion.dto';
import { ListarPublicacionesDto } from './dto/listar-publicaciones.dto';
import { PaginacionDto } from '../common/dto/paginacion.dto';
import { RankingDto } from './dto/ranking.dto';
import { PublicacionesService } from './publicaciones.service';
import { GuardadosService } from './guardados.service';
import { CompartidosService } from './compartidos.service';
import { CompartirPublicacionDto } from './dto/compartir-publicacion.dto';

@Controller('publicaciones')
@UseGuards(AuthGuard) // toda la app exige estar logueado
export class PublicacionesController {
  constructor(
    private readonly service: PublicacionesService,
    private readonly guardados: GuardadosService,
    private readonly compartidos: CompartidosService,
  ) {}

  @Post() // 201
  @UseInterceptors(FileInterceptor('imagen', perfilUpload))
  crear(@Body() dto: CrearPublicacionDto, @UsuarioActual() u: UsuarioToken, @UploadedFile() file?: Express.Multer.File) {
    return this.service.crear(dto, u.sub, file);
  }

  @Get()
  listar(@Query() q: ListarPublicacionesDto, @UsuarioActual() u: UsuarioToken) {
    return this.service.listar(q, u.sub);
  }

  @Get('ranking')
  ranking(@Query() q: RankingDto) {
    return this.service.ranking(q);
  }

  // OJO: estas dos tienen que ir ANTES de @Get(':id'). Si no, Nest toma "guardadas" o
  // "compartidas" como si fueran un id.
  @Get('guardadas') // 200
  listarGuardadas(@Query() q: PaginacionDto, @UsuarioActual() u: UsuarioToken) {
    return this.service.listarGuardadas(u.sub, q.offset, q.limit);
  }

  // Lo que OTROS le compartieron al usuario del token. No recibe ningún id de usuario:
  // así nadie puede pedir lo que se le compartió a otra persona.
  @Get('compartidas') // 200
  listarCompartidas(@Query() q: PaginacionDto, @UsuarioActual() u: UsuarioToken) {
    return this.service.listarCompartidas(u.sub, q.offset, q.limit);
  }

  @Get(':id')
  obtenerPorId(@Param('id', ParseObjectIdPipe) id: string, @UsuarioActual() u: UsuarioToken) {
    return this.service.obtenerPorId(id, u.sub);
  }

  @Delete(':id')
  eliminar(@Param('id', ParseObjectIdPipe) id: string, @UsuarioActual() u: UsuarioToken) {
    return this.service.eliminar(id, u);
  }

  @Post(':id/like') // 201
  darMeGusta(@Param('id', ParseObjectIdPipe) id: string, @UsuarioActual() u: UsuarioToken) {
    return this.service.darMeGusta(id, u.sub);
  }

  @Delete(':id/like')
  quitarMeGusta(@Param('id', ParseObjectIdPipe) id: string, @UsuarioActual() u: UsuarioToken) {
    return this.service.quitarMeGusta(id, u.sub);
  }

  @Post(':id/guardar') // 201: se creó un guardado
  guardar(@Param('id', ParseObjectIdPipe) id: string, @UsuarioActual() u: UsuarioToken) {
    return this.guardados.guardar(id, u.sub);
  }

  @Post(':id/quitar-guardado')
  @HttpCode(200) // POST responde 201 por defecto, pero acá no se crea nada
  quitarGuardado(@Param('id', ParseObjectIdPipe) id: string, @UsuarioActual() u: UsuarioToken) {
    return this.guardados.quitar(id, u.sub);
  }

  @Post(':id/compartir') // 201: se creó un compartido
  compartir(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: CompartirPublicacionDto,
    @UsuarioActual() u: UsuarioToken, // quién comparte: SIEMPRE del token
  ) {
    return this.compartidos.compartir(id, u.sub, dto.destinatarioId);
  }
}