import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, Repository } from 'typeorm';
import { Promocao } from './entities/promocao.entity';
import { ProdutoPromocao } from './entities/produto_promocao.entity';
import { Produto } from '../catalogo/entities/produto.entity';
import { CreatePromocaoDto } from './dto/create-promocao.dto';
import { UpdatePromocaoDto } from './dto/update-promocao.dto';
import { UpdateStatusPromocaoDto } from './dto/update-status-promocao.dto';
import { VincularProdutosPromocaoDto } from './dto/vincular-produtos-promocao.dto';
import { ValidarCupomDto } from './dto/validar-cupom.dto';
import { SimularDescontoDto } from './dto/simular-desconto.dto';

export interface PromocaoResumo {
  idPromocao: string;
  titulo: string;
  codigo: string | null;
  tipoDesconto: string;
  valorDesconto: number;
  cor: string | null;
  dataFim: Date;
}

export interface PromocaoAplicadaResumo {
  idPromocao: string;
  titulo: string;
  codigo: string | null;
  tipoDesconto: string;
  valorDesconto: number;
  categoria: 'produto' | 'combo' | 'cupom';
  valorEconomizado: number;
}

export interface ItemCalculoEntrada {
  produto: Produto;
  quantidade: number;
}

export interface ItemCalculoResultado {
  idProduto: string;
  nome: string;
  quantidade: number;
  precoUnitario: number;
  precoUnitarioFinal: number;
  descontoUnitario: number;
  descontoTotalItem: number;
  subtotalBrutoItem: number;
  valorTotalItem: number;
  promocaoAplicada: PromocaoResumo | null;
}

export interface ResultadoCalculoDesconto {
  subtotalBruto: number;
  descontoProdutos: number;
  descontoCombos: number;
  descontoCupom: number;
  descontoTotal: number;
  freteOriginal: number;
  descontoFrete: number;
  freteFinal: number;
  valorTotal: number;
  promocoesAplicadas: PromocaoAplicadaResumo[];
  cupomAplicado: PromocaoResumo | null;
  itens: ItemCalculoResultado[];
}

export interface ProdutoComPromocao extends Produto {
  precoPromocional: number | null;
  promocaoAtiva: PromocaoResumo | null;
}

@Injectable()
export class PromocaoService {
  constructor(
    private readonly dataSource: DataSource,

    @InjectRepository(Promocao)
    private readonly promocaoRepo: Repository<Promocao>,

    @InjectRepository(ProdutoPromocao)
    private readonly produtoPromocaoRepo: Repository<ProdutoPromocao>,

    @InjectRepository(Produto)
    private readonly produtoRepo: Repository<Produto>,
  ) {}

  private round2(valor: number): number {
    return Math.round((valor + Number.EPSILON) * 100) / 100;
  }

  private normalizarCodigo(codigo?: string | null): string | null {
    if (codigo === undefined || codigo === null) return null;
    const limpo = codigo.trim().toUpperCase();
    return limpo.length > 0 ? limpo : null;
  }

  private isVigente(promocao: Promocao, agora = new Date()): boolean {
    return (
      promocao.status === 'ativa' &&
      new Date(promocao.dataInicio) <= agora &&
      new Date(promocao.dataFim) >= agora
    );
  }

  private toResumo(promocao: Promocao): PromocaoResumo {
    return {
      idPromocao: promocao.idPromocao,
      titulo: promocao.titulo,
      codigo: promocao.codigo ?? null,
      tipoDesconto: promocao.tipoDesconto,
      valorDesconto: Number(promocao.valorDesconto),
      cor: promocao.cor ?? null,
      dataFim: promocao.dataFim,
    };
  }

  private validarRegrasPromocao(params: {
    tipoDesconto: string;
    valorDesconto: number;
    dataInicio: Date;
    dataFim: Date;
  }) {
    if (Number.isNaN(params.dataInicio.getTime()) || Number.isNaN(params.dataFim.getTime())) {
      throw new BadRequestException('Datas de início e fim inválidas');
    }

    if (params.dataFim <= params.dataInicio) {
      throw new BadRequestException('dataFim deve ser posterior a dataInicio');
    }

    if (params.tipoDesconto === 'percentual') {
      if (params.valorDesconto <= 0 || params.valorDesconto > 100) {
        throw new BadRequestException(
          'Para desconto percentual, valorDesconto deve estar entre 0.01 e 100',
        );
      }
    } else if (params.tipoDesconto === 'fixo') {
      if (params.valorDesconto <= 0) {
        throw new BadRequestException(
          'Para desconto fixo, valorDesconto deve ser maior que zero',
        );
      }
    }
  }

  private async validarCodigoUnico(codigo: string, ignorarId?: string) {
    const existente = await this.promocaoRepo
      .createQueryBuilder('promocao')
      .where('UPPER(promocao.codigo) = :codigo', { codigo })
      .getOne();

    if (existente && existente.idPromocao !== ignorarId) {
      throw new ConflictException(`Já existe uma promoção com o código "${codigo}"`);
    }
  }

  private async buscarEValidarProdutos(produtoIds: string[]): Promise<Produto[]> {
    const idsUnicos = Array.from(new Set(produtoIds));
    if (idsUnicos.length === 0) return [];

    const produtos = await this.produtoRepo.findBy({
      idProduto: In(idsUnicos),
    });

    if (produtos.length !== idsUnicos.length) {
      const encontrados = new Set(produtos.map((p) => p.idProduto));
      const faltantes = idsUnicos.filter((id) => !encontrados.has(id));
      throw new NotFoundException(
        `Produtos não encontrados: ${faltantes.join(', ')}`,
      );
    }

    return produtos;
  }

  private calcularDescontoValor(
    base: number,
    tipoDesconto: string,
    valorDesconto: number,
  ): number {
    if (base <= 0) return 0;
    if (tipoDesconto === 'percentual') {
      return this.round2(Math.min(base, base * (valorDesconto / 100)));
    }
    if (tipoDesconto === 'fixo') {
      return this.round2(Math.min(base, valorDesconto));
    }
    return 0;
  }

  /* -------------------------------------------------------- CRUD */

  async create(dto: CreatePromocaoDto) {
    const dataInicio = new Date(dto.dataInicio);
    const dataFim = new Date(dto.dataFim);

    this.validarRegrasPromocao({
      tipoDesconto: dto.tipoDesconto,
      valorDesconto: dto.valorDesconto,
      dataInicio,
      dataFim,
    });

    const codigo = this.normalizarCodigo(dto.codigo);
    if (codigo) {
      await this.validarCodigoUnico(codigo);
    }

    const produtos =
      dto.produtoIds && dto.produtoIds.length > 0
        ? await this.buscarEValidarProdutos(dto.produtoIds)
        : [];

    const idCriado = await this.dataSource.transaction(async (manager) => {
      const promocao = manager.create(Promocao, {
        titulo: dto.titulo.trim(),
        descricao: dto.descricao ?? null,
        tipoDesconto: dto.tipoDesconto,
        valorDesconto: dto.valorDesconto.toFixed(2),
        dataInicio,
        dataFim,
        cor: dto.cor ?? null,
        codigo,
        valorMinimo:
          dto.valorMinimo !== undefined ? dto.valorMinimo.toFixed(2) : null,
        quantidadeMinima: dto.quantidadeMinima ?? null,
        status: dto.status ?? 'rascunho',
      });

      const salva = await manager.save(Promocao, promocao);

      if (produtos.length > 0) {
        const vinculos = produtos.map((produto) =>
          manager.create(ProdutoPromocao, {
            promocao: salva,
            produto,
          }),
        );
        await manager.save(ProdutoPromocao, vinculos);
      }

      return salva.idPromocao;
    });

    return this.findOne(idCriado);
  }

  async findAll(filtros?: {
    status?: string;
    tipoDesconto?: string;
    busca?: string;
    apenasAtivas?: boolean;
    somenteCupons?: boolean;
    excluirCupons?: boolean;
  }) {
    const qb = this.promocaoRepo
      .createQueryBuilder('promocao')
      .leftJoinAndSelect('promocao.produtosPromocao', 'pp')
      .leftJoinAndSelect('pp.produto', 'produto')
      .leftJoinAndSelect('produto.imagens', 'imagem')
      .orderBy('promocao.dataCadastro', 'DESC');

    if (filtros?.apenasAtivas) {
      const agora = new Date();
      qb.andWhere('promocao.status = :statusAtiva', { statusAtiva: 'ativa' })
        .andWhere('promocao.dataInicio <= :agora', { agora })
        .andWhere('promocao.dataFim >= :agora', { agora });
    } else if (filtros?.status) {
      qb.andWhere('promocao.status = :status', { status: filtros.status });
    }

    if (filtros?.tipoDesconto) {
      qb.andWhere('promocao.tipoDesconto = :tipoDesconto', {
        tipoDesconto: filtros.tipoDesconto,
      });
    }

    if (filtros?.somenteCupons) {
      qb.andWhere('promocao.codigo IS NOT NULL');
    } else if (filtros?.excluirCupons) {
      qb.andWhere('promocao.codigo IS NULL');
    }

    if (filtros?.busca) {
      qb.andWhere(
        '(LOWER(promocao.titulo) LIKE LOWER(:busca) OR LOWER(COALESCE(promocao.descricao, \'\')) LIKE LOWER(:busca) OR LOWER(COALESCE(promocao.codigo, \'\')) LIKE LOWER(:busca))',
        { busca: `%${filtros.busca}%` },
      );
    }

    return qb.getMany();
  }

  async findAtivas() {
    return this.findAll({ apenasAtivas: true, excluirCupons: true });
  }

  async findCuponsAtivos() {
    return this.findAll({ apenasAtivas: true, somenteCupons: true });
  }

  async findOne(id: string, apenasAtiva = false) {
    const promocao = await this.promocaoRepo.findOne({
      where: { idPromocao: id },
      relations: [
        'produtosPromocao',
        'produtosPromocao.produto',
        'produtosPromocao.produto.imagens',
      ],
    });

    if (!promocao) {
      throw new NotFoundException(`Promoção #${id} não encontrada`);
    }

    if (apenasAtiva && (!this.isVigente(promocao) || Boolean(promocao.codigo))) {
      throw new NotFoundException(`Promoção #${id} não encontrada ou inativa`);
    }

    return promocao;
  }

  async update(id: string, dto: UpdatePromocaoDto) {
    const promocao = await this.findOne(id);

    const tipoDesconto = dto.tipoDesconto ?? promocao.tipoDesconto;
    const valorDesconto =
      dto.valorDesconto !== undefined
        ? dto.valorDesconto
        : Number(promocao.valorDesconto);
    const dataInicio = dto.dataInicio
      ? new Date(dto.dataInicio)
      : new Date(promocao.dataInicio);
    const dataFim = dto.dataFim
      ? new Date(dto.dataFim)
      : new Date(promocao.dataFim);

    this.validarRegrasPromocao({
      tipoDesconto,
      valorDesconto,
      dataInicio,
      dataFim,
    });

    let codigo = promocao.codigo;
    if (dto.codigo !== undefined) {
      codigo = this.normalizarCodigo(dto.codigo);
      if (codigo) {
        await this.validarCodigoUnico(codigo, id);
      }
    }

    const produtos =
      dto.produtoIds !== undefined
        ? await this.buscarEValidarProdutos(dto.produtoIds)
        : undefined;

    await this.dataSource.transaction(async (manager) => {
      if (dto.titulo !== undefined) promocao.titulo = dto.titulo.trim();
      if (dto.descricao !== undefined) promocao.descricao = dto.descricao;
      promocao.tipoDesconto = tipoDesconto;
      promocao.valorDesconto = valorDesconto.toFixed(2);
      promocao.dataInicio = dataInicio;
      promocao.dataFim = dataFim;
      if (dto.cor !== undefined) promocao.cor = dto.cor;
      promocao.codigo = codigo;
      if (dto.valorMinimo !== undefined) {
        promocao.valorMinimo = dto.valorMinimo.toFixed(2);
      }
      if (dto.quantidadeMinima !== undefined) {
        promocao.quantidadeMinima = dto.quantidadeMinima;
      }
      if (dto.status !== undefined) promocao.status = dto.status;

      await manager.save(Promocao, promocao);

      if (produtos !== undefined) {
        await manager.delete(ProdutoPromocao, {
          promocao: { idPromocao: id },
        });

        if (produtos.length > 0) {
          const vinculos = produtos.map((produto) =>
            manager.create(ProdutoPromocao, {
              promocao,
              produto,
            }),
          );
          await manager.save(ProdutoPromocao, vinculos);
        }
      }
    });

    return this.findOne(id);
  }

  async updateStatus(id: string, dto: UpdateStatusPromocaoDto) {
    const promocao = await this.findOne(id);
    promocao.status = dto.status;
    await this.promocaoRepo.save(promocao);
    return this.findOne(id);
  }

  async vincularProdutos(id: string, dto: VincularProdutosPromocaoDto) {
    const promocao = await this.findOne(id);
    const produtos = await this.buscarEValidarProdutos(dto.produtoIds);

    const jaVinculados = new Set(
      (promocao.produtosPromocao ?? []).map((pp) => pp.produto.idProduto),
    );

    const novos = produtos.filter((p) => !jaVinculados.has(p.idProduto));

    if (novos.length > 0) {
      const vinculos = novos.map((produto) =>
        this.produtoPromocaoRepo.create({
          promocao,
          produto,
        }),
      );
      await this.produtoPromocaoRepo.save(vinculos);
    }

    return this.findOne(id);
  }

  async desvincularProduto(id: string, idProduto: string) {
    await this.findOne(id);

    const vinculo = await this.produtoPromocaoRepo.findOne({
      where: {
        promocao: { idPromocao: id },
        produto: { idProduto },
      },
    });

    if (!vinculo) {
      throw new NotFoundException(
        `Produto #${idProduto} não está vinculado à promoção #${id}`,
      );
    }

    await this.produtoPromocaoRepo.remove(vinculo);
    return this.findOne(id);
  }

  async remove(id: string) {
    const promocao = await this.findOne(id);
    promocao.status = 'inativa';
    await this.promocaoRepo.save(promocao);
    return { message: `Promoção #${id} desativada com sucesso` };
  }

  /* -------------------------------------------------------- CUPONS */

  async validarCupom(dto: ValidarCupomDto) {
    const codigo = this.normalizarCodigo(dto.codigo);
    if (!codigo) {
      throw new BadRequestException('Informe um código de cupom válido');
    }

    const promocao = await this.promocaoRepo
      .createQueryBuilder('promocao')
      .leftJoinAndSelect('promocao.produtosPromocao', 'pp')
      .leftJoinAndSelect('pp.produto', 'produto')
      .where('UPPER(promocao.codigo) = :codigo', { codigo })
      .getOne();

    if (!promocao) {
      throw new NotFoundException(`Cupom "${codigo}" não encontrado`);
    }

    if (!this.isVigente(promocao)) {
      throw new BadRequestException(
        `Cupom "${codigo}" está inativo ou fora do período de vigência`,
      );
    }

    const valorMinimo = promocao.valorMinimo ? Number(promocao.valorMinimo) : 0;
    if (dto.subtotal !== undefined && valorMinimo > 0 && dto.subtotal < valorMinimo) {
      throw new BadRequestException(
        `Cupom "${codigo}" exige valor mínimo de R$ ${valorMinimo.toFixed(2)}`,
      );
    }

    const descontoEstimado =
      dto.subtotal !== undefined
        ? this.calcularDescontoValor(
            dto.subtotal,
            promocao.tipoDesconto,
            Number(promocao.valorDesconto),
          )
        : null;

    return {
      valido: true,
      cupom: {
        ...this.toResumo(promocao),
        valorMinimo: promocao.valorMinimo ? Number(promocao.valorMinimo) : null,
        quantidadeMinima: promocao.quantidadeMinima ?? null,
        produtoIds: (promocao.produtosPromocao ?? []).map(
          (pp) => pp.produto.idProduto,
        ),
      },
      descontoEstimado,
    };
  }

  /* -------------------------------------------------------- ENGINE DE DESCONTOS */

  private async carregarPromocoesVigentes(): Promise<Promocao[]> {
    const agora = new Date();
    return this.promocaoRepo
      .createQueryBuilder('promocao')
      .leftJoinAndSelect('promocao.produtosPromocao', 'pp')
      .leftJoinAndSelect('pp.produto', 'produto')
      .where('promocao.status = :status', { status: 'ativa' })
      .andWhere('promocao.dataInicio <= :agora', { agora })
      .andWhere('promocao.dataFim >= :agora', { agora })
      .getMany();
  }

  private ehCampanhaDiretaProduto(promocao: Promocao): boolean {
    const temProdutos = (promocao.produtosPromocao?.length ?? 0) > 0;
    const exigeComboQtd = (promocao.quantidadeMinima ?? 0) > 1;
    const exigeValorMin =
      promocao.valorMinimo !== null && Number(promocao.valorMinimo) > 0;

    return (
      !promocao.codigo &&
      promocao.tipoDesconto !== 'frete_gratis' &&
      temProdutos &&
      !exigeComboQtd &&
      !exigeValorMin
    );
  }

  async enriquecerProdutosComPromocao(
    produtos: Produto[],
  ): Promise<ProdutoComPromocao[]> {
    if (produtos.length === 0) return [];

    const promocoesVigentes = await this.carregarPromocoesVigentes();
    const diretas = promocoesVigentes.filter((p) =>
      this.ehCampanhaDiretaProduto(p),
    );

    const mapaPromosPorProduto = new Map<string, Promocao[]>();
    for (const promo of diretas) {
      for (const pp of promo.produtosPromocao ?? []) {
        const idProd = pp.produto?.idProduto;
        if (!idProd) continue;
        const lista = mapaPromosPorProduto.get(idProd) ?? [];
        lista.push(promo);
        mapaPromosPorProduto.set(idProd, lista);
      }
    }

    return produtos.map((produto) => {
      const precoBase = Number(produto.precoVenda);
      const candidatas = mapaPromosPorProduto.get(produto.idProduto) ?? [];

      let melhorDesconto = 0;
      let melhorPromocao: Promocao | null = null;

      for (const promo of candidatas) {
        const desc = this.calcularDescontoValor(
          precoBase,
          promo.tipoDesconto,
          Number(promo.valorDesconto),
        );
        if (desc > melhorDesconto) {
          melhorDesconto = desc;
          melhorPromocao = promo;
        }
      }

      const precoPromocional =
        melhorPromocao && melhorDesconto > 0
          ? this.round2(Math.max(0, precoBase - melhorDesconto))
          : null;

      return {
        ...produto,
        precoPromocional,
        promocaoAtiva: melhorPromocao ? this.toResumo(melhorPromocao) : null,
      };
    });
  }

  async calcularDescontos(params: {
    itens: ItemCalculoEntrada[];
    codigoCupom?: string;
    frete?: number;
  }): Promise<ResultadoCalculoDesconto> {
    const freteOriginal = this.round2(Math.max(0, params.frete ?? 0));
    const promocoesVigentes = await this.carregarPromocoesVigentes();

    const promocoesDiretas = promocoesVigentes.filter((p) =>
      this.ehCampanhaDiretaProduto(p),
    );
    const promocoesCombo = promocoesVigentes.filter(
      (p) => !p.codigo && !this.ehCampanhaDiretaProduto(p),
    );

    const mapaDiretasPorProduto = new Map<string, Promocao[]>();
    for (const promo of promocoesDiretas) {
      for (const pp of promo.produtosPromocao ?? []) {
        const idProd = pp.produto?.idProduto;
        if (!idProd) continue;
        const lista = mapaDiretasPorProduto.get(idProd) ?? [];
        lista.push(promo);
        mapaDiretasPorProduto.set(idProd, lista);
      }
    }

    // 1. Campanhas diretas por produto
    const economiaPorCampanhaDireta = new Map<
      string,
      { promocao: Promocao; valor: number }
    >();

    const itensCalculados: ItemCalculoResultado[] = params.itens.map(
      ({ produto, quantidade }) => {
        const precoUnitario = this.round2(Number(produto.precoVenda));
        const subtotalBrutoItem = this.round2(precoUnitario * quantidade);
        const candidatas = mapaDiretasPorProduto.get(produto.idProduto) ?? [];

        let melhorDescontoUnit = 0;
        let melhorPromocao: Promocao | null = null;

        for (const promo of candidatas) {
          const descUnit = this.calcularDescontoValor(
            precoUnitario,
            promo.tipoDesconto,
            Number(promo.valorDesconto),
          );
          if (descUnit > melhorDescontoUnit) {
            melhorDescontoUnit = descUnit;
            melhorPromocao = promo;
          }
        }

        const descontoTotalItem = this.round2(melhorDescontoUnit * quantidade);
        const precoUnitarioFinal = this.round2(
          Math.max(0, precoUnitario - melhorDescontoUnit),
        );
        const valorTotalItem = this.round2(
          Math.max(0, subtotalBrutoItem - descontoTotalItem),
        );

        if (melhorPromocao && descontoTotalItem > 0) {
          const atual = economiaPorCampanhaDireta.get(melhorPromocao.idPromocao);
          economiaPorCampanhaDireta.set(melhorPromocao.idPromocao, {
            promocao: melhorPromocao,
            valor: this.round2((atual?.valor ?? 0) + descontoTotalItem),
          });
        }

        return {
          idProduto: produto.idProduto,
          nome: produto.nome,
          quantidade,
          precoUnitario,
          precoUnitarioFinal,
          descontoUnitario: melhorDescontoUnit,
          descontoTotalItem,
          subtotalBrutoItem,
          valorTotalItem,
          promocaoAplicada: melhorPromocao ? this.toResumo(melhorPromocao) : null,
        };
      },
    );

    const subtotalBruto = this.round2(
      itensCalculados.reduce((acc, i) => acc + i.subtotalBrutoItem, 0),
    );
    const descontoProdutos = this.round2(
      itensCalculados.reduce((acc, i) => acc + i.descontoTotalItem, 0),
    );
    const subtotalAposDiretas = this.round2(
      Math.max(0, subtotalBruto - descontoProdutos),
    );

    const promocoesAplicadas: PromocaoAplicadaResumo[] = [];
    for (const { promocao, valor } of economiaPorCampanhaDireta.values()) {
      promocoesAplicadas.push({
        idPromocao: promocao.idPromocao,
        titulo: promocao.titulo,
        codigo: null,
        tipoDesconto: promocao.tipoDesconto,
        valorDesconto: Number(promocao.valorDesconto),
        categoria: 'produto',
        valorEconomizado: valor,
      });
    }

    // 2. Combos e promoções automáticas por quantidade / valor mínimo
    let melhorCombo: { promocao: Promocao; valor: number } | null = null;
    let melhorFreteGratisAuto: Promocao | null = null;

    for (const promo of promocoesCombo) {
      const produtoIdsPromo = new Set(
        (promo.produtosPromocao ?? []).map((pp) => pp.produto.idProduto),
      );
      const itensElegiveis =
        produtoIdsPromo.size > 0
          ? itensCalculados.filter((i) => produtoIdsPromo.has(i.idProduto))
          : itensCalculados;

      if (itensElegiveis.length === 0) continue;

      const qtdElegivel = itensElegiveis.reduce(
        (acc, i) => acc + i.quantidade,
        0,
      );
      const baseElegivel = this.round2(
        itensElegiveis.reduce((acc, i) => acc + i.valorTotalItem, 0),
      );

      if (promo.quantidadeMinima && qtdElegivel < promo.quantidadeMinima) {
        continue;
      }
      if (promo.valorMinimo && baseElegivel < Number(promo.valorMinimo)) {
        continue;
      }

      if (promo.tipoDesconto === 'frete_gratis') {
        if (!melhorFreteGratisAuto && freteOriginal > 0) {
          melhorFreteGratisAuto = promo;
        }
        continue;
      }

      const desc = this.calcularDescontoValor(
        baseElegivel,
        promo.tipoDesconto,
        Number(promo.valorDesconto),
      );

      if (desc > (melhorCombo?.valor ?? 0)) {
        melhorCombo = { promocao: promo, valor: desc };
      }
    }

    const descontoCombos = melhorCombo ? melhorCombo.valor : 0;
    if (melhorCombo && descontoCombos > 0) {
      promocoesAplicadas.push({
        idPromocao: melhorCombo.promocao.idPromocao,
        titulo: melhorCombo.promocao.titulo,
        codigo: null,
        tipoDesconto: melhorCombo.promocao.tipoDesconto,
        valorDesconto: Number(melhorCombo.promocao.valorDesconto),
        categoria: 'combo',
        valorEconomizado: descontoCombos,
      });
    }

    let descontoFrete = 0;
    if (melhorFreteGratisAuto && freteOriginal > 0) {
      descontoFrete = freteOriginal;
      promocoesAplicadas.push({
        idPromocao: melhorFreteGratisAuto.idPromocao,
        titulo: melhorFreteGratisAuto.titulo,
        codigo: null,
        tipoDesconto: melhorFreteGratisAuto.tipoDesconto,
        valorDesconto: Number(melhorFreteGratisAuto.valorDesconto),
        categoria: 'combo',
        valorEconomizado: freteOriginal,
      });
    }

    // 3. Cupom explícito
    let descontoCupom = 0;
    let cupomAplicado: PromocaoResumo | null = null;

    const codigoNormalizado = this.normalizarCodigo(params.codigoCupom);
    if (codigoNormalizado) {
      const cupom = promocoesVigentes.find(
        (p) => this.normalizarCodigo(p.codigo) === codigoNormalizado,
      );

      if (!cupom) {
        throw new BadRequestException(
          `Cupom "${codigoNormalizado}" inválido, inativo ou expirado`,
        );
      }

      const produtoIdsCupom = new Set(
        (cupom.produtosPromocao ?? []).map((pp) => pp.produto.idProduto),
      );
      const itensElegiveis =
        produtoIdsCupom.size > 0
          ? itensCalculados.filter((i) => produtoIdsCupom.has(i.idProduto))
          : itensCalculados;

      if (itensElegiveis.length === 0) {
        throw new BadRequestException(
          `Cupom "${codigoNormalizado}" não se aplica aos produtos selecionados`,
        );
      }

      const qtdElegivel = itensElegiveis.reduce(
        (acc, i) => acc + i.quantidade,
        0,
      );
      const baseElegivelBruta = this.round2(
        itensElegiveis.reduce((acc, i) => acc + i.valorTotalItem, 0),
      );
      const saldoRestantePedido = this.round2(
        Math.max(0, subtotalAposDiretas - descontoCombos),
      );
      const baseCupom = this.round2(
        Math.min(baseElegivelBruta, saldoRestantePedido),
      );

      if (cupom.quantidadeMinima && qtdElegivel < cupom.quantidadeMinima) {
        throw new BadRequestException(
          `Cupom "${codigoNormalizado}" exige no mínimo ${cupom.quantidadeMinima} item(ns) elegível(is)`,
        );
      }

      if (cupom.valorMinimo && baseElegivelBruta < Number(cupom.valorMinimo)) {
        throw new BadRequestException(
          `Cupom "${codigoNormalizado}" exige valor mínimo de R$ ${Number(cupom.valorMinimo).toFixed(2)}`,
        );
      }

      cupomAplicado = this.toResumo(cupom);

      if (cupom.tipoDesconto === 'frete_gratis') {
        const economiaFrete = this.round2(
          Math.max(0, freteOriginal - descontoFrete),
        );
        descontoFrete = freteOriginal;
        promocoesAplicadas.push({
          idPromocao: cupom.idPromocao,
          titulo: cupom.titulo,
          codigo: cupom.codigo,
          tipoDesconto: cupom.tipoDesconto,
          valorDesconto: Number(cupom.valorDesconto),
          categoria: 'cupom',
          valorEconomizado: economiaFrete,
        });
      } else {
        descontoCupom = this.calcularDescontoValor(
          baseCupom,
          cupom.tipoDesconto,
          Number(cupom.valorDesconto),
        );
        promocoesAplicadas.push({
          idPromocao: cupom.idPromocao,
          titulo: cupom.titulo,
          codigo: cupom.codigo,
          tipoDesconto: cupom.tipoDesconto,
          valorDesconto: Number(cupom.valorDesconto),
          categoria: 'cupom',
          valorEconomizado: descontoCupom,
        });
      }
    }

    const descontoTotal = this.round2(
      Math.min(subtotalBruto, descontoProdutos + descontoCombos + descontoCupom),
    );
    const freteFinal = this.round2(Math.max(0, freteOriginal - descontoFrete));
    const valorTotal = this.round2(
      Math.max(0, subtotalBruto - descontoTotal) + freteFinal,
    );

    return {
      subtotalBruto,
      descontoProdutos,
      descontoCombos,
      descontoCupom,
      descontoTotal,
      freteOriginal,
      descontoFrete,
      freteFinal,
      valorTotal,
      promocoesAplicadas,
      cupomAplicado,
      itens: itensCalculados,
    };
  }

  async simularDesconto(dto: SimularDescontoDto) {
    const ids = dto.itens.map((i) => i.idProduto);
    const produtos = await this.buscarEValidarProdutos(ids);
    const mapaProdutos = new Map(produtos.map((p) => [p.idProduto, p]));

    const itens: ItemCalculoEntrada[] = dto.itens.map((item) => {
      const produto = mapaProdutos.get(item.idProduto)!;
      if (produto.status !== 'ativo') {
        throw new BadRequestException(
          `Produto "${produto.nome}" não está ativo`,
        );
      }
      return {
        produto,
        quantidade: item.quantidade,
      };
    });

    return this.calcularDescontos({
      itens,
      codigoCupom: dto.codigoCupom,
      frete: dto.frete ?? 0,
    });
  }
}
