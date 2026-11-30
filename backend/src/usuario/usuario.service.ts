import { BadRequestException, ConflictException, Injectable, NotFoundException, OnModuleInit, UnauthorizedException } from '@nestjs/common';
import { CreateUsuarioDto } from './dto/create-usuario.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { Usuario } from './entities/usuario.entity';
import { Repository } from 'typeorm';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';
import { AdminUpdateUsuarioDto } from './dto/Admin-update-usuario.dto';
import { seedAdmin } from '../database/seeds/seed-admin';
import * as bcrypt from 'bcrypt';

@Injectable()
export class UsuarioService implements OnModuleInit {
  constructor(@InjectRepository(Usuario) private readonly repositorioUsuario: Repository<Usuario>) { }

  async onModuleInit() {
    await seedAdmin(this.repositorioUsuario);
  }

  async createUser(createUsuarioDto: CreateUsuarioDto) {
    if (await this.findOneByEmail(createUsuarioDto.email)) throw new ConflictException('Este Email já está cadastrado');
    const novo_usuario = this.repositorioUsuario.create(createUsuarioDto);
    return this.repositorioUsuario.save(novo_usuario);
  }

  async removeUser(id: string, actorId?: string) {
    if (actorId && String(actorId) === String(id)) {
      throw new BadRequestException('Você não pode desativar a própria conta.');
    }
    const usuario = await this.findOneById(id);
    if (!usuario) {
      throw new NotFoundException('Usuário não encontrado');
    }
    else {
      await this.repositorioUsuario.update(id, { status: 'inativo' },);
    }
    return { message: 'Usuário desativado com sucesso' };
  }

  async updateUser(id: string, dto: UpdateUsuarioDto) {
    const usuario = await this.findOneByIdWithPassword(id);
    if (!usuario) {
      throw new NotFoundException('Usuário não encontrado');
    }

    const dados = { ...dto };
    if (dados.senha) {
      if (await bcrypt.compare(dados.senhaAntiga, usuario.senhaHash)) {
        dados['senhaHash'] = await bcrypt.hash(dados.senha, 10);
        delete dados.senha;
        delete dados.senhaAntiga
      }
      else throw new UnauthorizedException('Senha antiga incorreta');
    }
    if (dados.email) {
      const existente = await this.findOneByEmail(dados.email);
      if (existente && existente.idUsuario !== id) {
        throw new ConflictException('Este Email já está cadastrado');
      }
    }
    await this.repositorioUsuario.update(id, dados);
    return { message: 'Usuário atualizado com sucesso' };
  }

  async adminUpdateUser(id: string, dto: AdminUpdateUsuarioDto, actorId?: string) {
    if (actorId && String(actorId) === String(id)) {
      if (dto.cargo && dto.cargo !== 'admin') {
        throw new BadRequestException('Você não pode rebaixar o próprio cargo.');
      }
      if (dto.status && dto.status !== 'ativo') {
        throw new BadRequestException('Você não pode desativar a própria conta.');
      }
    }
    const usuario = await this.findOneById(id);
    if (!usuario) {
      throw new NotFoundException('Usuário não encontrado');
    }

    const dados = { ...dto };
    if (dados.senha) {
      dados['senhaHash'] = await bcrypt.hash(dados.senha, 10);
      delete dados.senha;
    }
    if (dados.email) {
      const existente = await this.findOneByEmail(dados.email);
      if (existente && existente.idUsuario !== id) {
        throw new ConflictException('Este Email já está cadastrado');
      }
    }
    await this.repositorioUsuario.update(id, dados);
    return { message: 'Usuário atualizado com sucesso' };
  }

  findOneByEmail(email: string) {
    return this.repositorioUsuario.findOneBy({ email: email, });
  }

  findOneById(id: string) {
    return this.repositorioUsuario.findOneBy({ idUsuario: id, });
  }

  async findOneByIdWithPassword(id: string) {
    return this.repositorioUsuario
      .createQueryBuilder('usuario')
      .addSelect('usuario.senhaHash')
      .where('usuario.idUsuario = :id', { id })
      .getOne();
  }

  async findOneByEmailWithPassword(email: string) {
    return this.repositorioUsuario
      .createQueryBuilder('usuario')
      .addSelect('usuario.senhaHash')
      .where('usuario.email = :email', { email })
      .getOne();
  }

  findAll() {
    return this.repositorioUsuario.find();
  }
}
