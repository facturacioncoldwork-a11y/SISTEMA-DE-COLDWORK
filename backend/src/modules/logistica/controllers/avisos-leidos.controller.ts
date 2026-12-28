import { Body, Controller, Get, HttpCode, Put } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiHeader,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiTags,
} from '@nestjs/swagger';
import {
  Area,
  Empresa,
  RequiereArea,
  Usuario,
  type EmpresaActual,
  type UsuarioActual,
} from '../../../common/index.js';
import { MarcarAvisosDto } from '../dto/index.js';
import { AvisosLeidosService } from '../services/index.js';

@ApiTags('Logística')
@ApiBearerAuth()
@ApiHeader({
  name: 'X-Empresa-Id',
  required: true,
  description: 'UUID de la empresa con la que se trabaja',
})
@RequiereArea(Area.Logistica)
@Controller({ path: 'logistica/avisos-leidos', version: '1' })
export class AvisosLeidosController {
  constructor(private readonly avisos: AvisosLeidosService) {}

  @Get()
  @ApiOkResponse({ type: [String] })
  listar(@Usuario() u: UsuarioActual, @Empresa() e: EmpresaActual) {
    return this.avisos.listar(u, e);
  }

  @Put()
  @HttpCode(204)
  @ApiNoContentResponse()
  marcar(
    @Usuario() u: UsuarioActual,
    @Empresa() e: EmpresaActual,
    @Body() dto: MarcarAvisosDto,
  ) {
    return this.avisos.marcar(u, e, dto);
  }
}
