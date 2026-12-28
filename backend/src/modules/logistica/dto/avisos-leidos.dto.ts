import { ApiProperty } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsString,
  Length,
} from 'class-validator';

/** Body de PUT /api/v1/logistica/avisos-leidos */
export class MarcarAvisosDto {
  @ApiProperty({ type: [String], example: ['stock:agotado:uuid'] })
  @IsArray()
  @ArrayNotEmpty()
  @ArrayMaxSize(300)
  @IsString({ each: true })
  @Length(1, 200, { each: true })
  avisos!: string[];

  @ApiProperty({ description: 'false: vuelven a quedar sin leer' })
  @IsBoolean()
  leido!: boolean;
}
