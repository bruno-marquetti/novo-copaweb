import { supabase } from './supabase.js?v=9';
import { mostrarToast } from './copaweb.js?v=9';
import {
    PLATAFORMAS, TIPOS, STATUS, FORMATOS, MOTIVOS_PAUSA, MOTIVOS_REMOCAO,
    rotulo, rotuloJogo, escapeHTML, avatarHTML, buscarPerfis,
    formatarData, formatarDataHora, nomeRodada, dialogo, confirmarAcao
} from './catalogo.js?v=9';
import {
    gerarPartidas, gerarProximaRodadaSuico, totalRodadasSuico,
    calcularClassificacao, descobrirCampeao
} from './chaves.js?v=9';

const raiz = document.getElementById('raiz');
const campId = Number(new URLSearchParams(window.location.search).get('id'));

const E = {
    camp: null, uid: null, ehCriador: false,
    inscritos: [], perfis: {}, partidas: [], atualizacoes: [], dados: {},
    aba: 'geral', ocupado: false
};

const ABAS_VALIDAS = ['geral', 'chaves', 'participantes', 'atualizacoes', 'organizador'];

async function carregar() {
    const { data: camp } = await supabase.from('campeonatos').select('*').eq('id', campId).maybeSingle();
    if (!camp) return false;
    E.camp = camp;
    E.ehCriador = !!E.uid && camp.criador_id === E.uid;

    const [insc, part, atu] = await Promise.all([
        supabase.from('inscricoes').select('usuario_id, created_at').eq('campeonato_id', campId).order('created_at'),
        supabase.from('partidas').select('*').eq('campeonato_id', campId).order('rodada').order('posicao'),
        supabase.from('atualizacoes').select('*').eq('campeonato_id', campId).order('created_at', { ascending: false })
    ]);
    E.inscritos = (insc.data || []).map(i => i.usuario_id);
    E.partidas = part.data || [];
    E.atualizacoes = atu.data || [];

    const ids = [camp.criador_id, ...E.inscritos];
    E.partidas.forEach(p => ids.push(p.jogador1_id, p.jogador2_id, p.vencedor_id));
    if (E.uid) ids.push(E.uid);
    E.perfis = await buscarPerfis(ids);

    E.dados = {};
    if (E.ehCriador) {
        const { data } = await supabase.from('inscricao_dados').select('*').eq('campeonato_id', campId);
        (data || []).forEach(d => { E.dados[d.usuario_id] = d.dados; });
    }
    return true;
}

async function recarregar() {
    await carregar();
    render();
}

const nomeDe = (id) => E.perfis[id]?.nome || 'Jogador';
const souInscrito = () => !!E.uid && E.inscritos.includes(E.uid);
const vagasCheias = () => E.camp.vagas != null && E.inscritos.length >= E.camp.vagas;
const paraTexto = (t) => escapeHTML(t || '').replace(/\n/g, '<br>');

async function notificar(ids, titulo, mensagem, tipo = 'aviso') {
    const rows = [...new Set(ids)]
        .filter(id => id && id !== E.uid)
        .map(id => ({
            usuario_id: id, campeonato_id: campId, tipo,
            titulo: `${E.camp.nome}: ${titulo}`, mensagem
        }));
    if (rows.length === 0) return 0;
    const { error } = await supabase.from('notificacoes').insert(rows);
    if (error) {
        console.error(error);
        mostrarToast('Não foi possível enviar os avisos: ' + error.message, 'erro');
        return 0;
    }
    return rows.length;
}

async function publicarAtualizacao(titulo, mensagem) {
    const { error } = await supabase.from('atualizacoes').insert({ campeonato_id: campId, autor_id: E.uid, titulo, mensagem });
    if (error) console.error('Erro ao publicar atualização:', error);
}

async function substituirPartidas(linhas) {
    const { error: e1 } = await supabase.from('partidas').delete().eq('campeonato_id', campId);
    if (e1) return e1;
    if (linhas.length === 0) return null;
    const { error: e2 } = await supabase.from('partidas').insert(linhas.map(p => ({ ...p, campeonato_id: campId })));
    return e2 || null;
}

async function atualizarCampeonato(campos) {
    const { error } = await supabase.from('campeonatos')
        .update({ ...campos, atualizado_em: new Date().toISOString() }).eq('id', campId);
    if (error) { mostrarToast('Erro: ' + error.message, 'erro'); return false; }
    return true;
}

async function executar(fn) {
    if (E.ocupado) return;
    E.ocupado = true;
    try { await fn(); } catch (err) { console.error(err); mostrarToast('Ocorreu um erro: ' + (err.message || err), 'erro'); }
    E.ocupado = false;
    await recarregar();
}

function acaoUsuarioHTML() {
    const c = E.camp;
    const voltar = encodeURIComponent(`torneio.html?id=${campId}`);
    if (!E.uid) return `<a class="btn-card" href="login.html?volta=${voltar}">Faça login para se inscrever</a>`;
    if (souInscrito()) {
        let h = '<span class="selo-inscrito">✓ Você está inscrito</span>';
        if (c.status === 'inscricao') h += '<button class="btn-card btn-cinza" data-acao="cancelar-inscricao">Cancelar inscrição</button>';
        return h;
    }
    if (c.status !== 'inscricao') return '<button class="btn-card" disabled>Inscrições encerradas</button>';
    if (c.pausado) return '<button class="btn-card" disabled>Inscrições suspensas (campeonato pausado)</button>';
    if (vagasCheias()) return '<button class="btn-card" disabled>Vagas esgotadas</button>';
    return '<button class="btn-card" data-acao="inscrever">Inscrever-se</button>';
}

function cabecalhoHTML() {
    const c = E.camp;
    const criador = E.perfis[c.criador_id];
    const tags = [rotuloJogo(c.jogo), rotulo(FORMATOS, c.formato), rotulo(PLATAFORMAS, c.plataforma), rotulo(TIPOS, c.tipo), rotulo(STATUS, c.status)]
        .filter(Boolean).map(t => `<span class="tag tag-escura">${escapeHTML(t)}</span>`).join('');

    let campeao = '';
    if (c.status === 'finalizado') {
        const id = descobrirCampeao(c.formato, E.inscritos, E.partidas);
        if (id) campeao = `<div class="campeao">🏆 Campeão: ${avatarHTML(E.perfis[id], 26)} <strong>${escapeHTML(nomeDe(id))}</strong></div>`;
    }

    const meta = [
        criador ? `Organizado por ${avatarHTML(criador, 22)} <strong>${escapeHTML(criador.nome)}</strong>` : '',
        c.data_inicio ? `📅 ${escapeHTML(formatarData(c.data_inicio))}` : '',
        c.local ? `📍 ${escapeHTML(c.local)}` : '',
        `👥 ${E.inscritos.length}/${c.vagas ?? '-'} vagas`
    ].filter(Boolean).join(' <span class="sep">•</span> ');

    return `
    <section class="camp-topo">
        <div class="camp-topo-info">
            <div class="tags-card">${tags}</div>
            <h1>${escapeHTML(c.nome || 'Sem nome')}</h1>
            <p class="camp-meta">${meta}</p>
            ${campeao}
        </div>
        <div class="camp-topo-acoes">${acaoUsuarioHTML()}</div>
    </section>`;
}

function avisoPausaHTML() {
    const c = E.camp;
    if (!c.pausado) return '';
    return `
    <div class="aviso-pausa">
        <strong>⏸ Campeonato pausado pelo organizador</strong>
        <p>${c.pausa_motivo ? 'Motivo: ' + escapeHTML(c.pausa_motivo) : 'Sem motivo informado.'}</p>
        ${c.pausa_retorno ? `<p>Retorno previsto: ${escapeHTML(formatarData(c.pausa_retorno))}</p>` : ''}
        <p class="aviso-pausa-nota">Durante a pausa, novas inscrições e lançamento de resultados ficam suspensos.</p>
    </div>`;
}

function abasHTML() {
    const abas = [
        ['geral', 'Visão geral'],
        ['chaves', E.camp.formato === 'mata_mata' ? 'Chaves' : 'Tabela e rodadas'],
        ['participantes', `Participantes (${E.inscritos.length})`],
        ['atualizacoes', `Atualizações (${E.atualizacoes.length})`]
    ];
    if (E.ehCriador) abas.push(['organizador', '⚙ Organizador']);
    return `<div class="abas">${abas.map(([k, t]) =>
        `<button class="aba ${E.aba === k ? 'ativa' : ''}" data-acao="aba" data-aba="${k}">${t}</button>`).join('')}</div>`;
}

function abaGeralHTML() {
    const c = E.camp;
    const formato = FORMATOS.find(f => f[0] === c.formato);
    return `
    <div class="painel">
        <h3>Sobre o campeonato</h3>
        <p class="texto-livre">${c.descricao ? paraTexto(c.descricao) : 'Sem descrição.'}</p>
    </div>
    <div class="painel">
        <h3>Regras</h3>
        <p class="texto-livre">${c.regras ? paraTexto(c.regras) : 'O organizador ainda não publicou regras específicas.'}</p>
    </div>
    <div class="painel">
        <h3>Formato: ${escapeHTML(formato ? formato[1] : (c.formato || 'Não definido'))}</h3>
        <p class="texto-livre">${escapeHTML(formato ? formato[2] : '')}</p>
        <dl class="lista-info">
            <dt>Modalidade</dt><dd>${escapeHTML(rotuloJogo(c.jogo) || '-')}</dd>
            <dt>Plataforma</dt><dd>${escapeHTML(rotulo(PLATAFORMAS, c.plataforma) || '-')}</dd>
            <dt>Tipo</dt><dd>${escapeHTML(rotulo(TIPOS, c.tipo) || '-')}</dd>
            <dt>Início</dt><dd>${c.data_inicio ? escapeHTML(formatarData(c.data_inicio)) : 'A definir'}</dd>
            ${c.local ? `<dt>Local</dt><dd>${escapeHTML(c.local)}</dd>` : ''}
            <dt>Vagas</dt><dd>${E.inscritos.length} de ${c.vagas ?? '-'}</dd>
        </dl>
    </div>`;
}

function slotHTML(id, placar, venceu, bye, wo) {
    if (!id) return `<div class="slot slot-vazio"><span class="slot-nome">${bye ? 'BYE (folga)' : 'A definir'}</span></div>`;
    const p = E.perfis[id] || { nome: 'Jogador' };
    const removido = !E.inscritos.includes(id);
    return `<div class="slot ${venceu ? 'slot-venceu' : ''}">
        ${avatarHTML(p, 28)}
        <span class="slot-nome">${escapeHTML(p.nome)}${removido ? ' <em class="removido">(removido)</em>' : ''}</span>
        <span class="slot-placar">${wo ? 'W.O.' : (placar ?? '')}</span>
    </div>`;
}

function partidaHTML(p) {
    const fin = p.status === 'finalizada';
    const venc = p.vencedor_id;
    let acao = '';
    if (E.ehCriador && E.camp.status === 'andamento' && !p.bye && p.jogador1_id && p.jogador2_id) {
        acao = `<button class="btn-mini" data-acao="resultado" data-id="${p.id}">${fin ? 'Corrigir resultado' : 'Lançar resultado'}</button>`;
    }
    return `<div class="partida ${fin ? 'finalizada' : ''}">
        ${slotHTML(p.jogador1_id, p.placar1, fin && venc && venc === p.jogador1_id, p.bye && !p.jogador1_id, p.wo && venc === p.jogador1_id)}
        ${slotHTML(p.jogador2_id, p.placar2, fin && venc && venc === p.jogador2_id, p.bye && !p.jogador2_id, p.wo && venc === p.jogador2_id)}
        ${acao}
    </div>`;
}

function classificacaoHTML() {
    const tabela = calcularClassificacao(E.inscritos, E.partidas);
    const linhas = tabela.map((l, i) => `
        <tr>
            <td>${i + 1}</td>
            <td class="td-jogador">${avatarHTML(E.perfis[l.id], 26)}<span>${escapeHTML(nomeDe(l.id))}${E.inscritos.includes(l.id) ? '' : ' <em class="removido">(removido)</em>'}</span></td>
            <td><strong>${l.pontos}</strong></td><td>${l.jogos}</td><td>${l.vitorias}</td><td>${l.empates}</td><td>${l.derrotas}</td>
            <td>${l.gp}</td><td>${l.gc}</td><td>${l.sg > 0 ? '+' : ''}${l.sg}</td>
        </tr>`).join('');
    return `<div class="painel"><h3>Classificação</h3>
        <div class="tabela-rolagem"><table class="tabela">
            <thead><tr><th>#</th><th>Jogador</th><th>Pts</th><th>J</th><th>V</th><th>E</th><th>D</th><th>GP</th><th>GC</th><th>SG</th></tr></thead>
            <tbody>${linhas}</tbody></table></div></div>`;
}

function abaChavesHTML() {
    const c = E.camp;
    if (E.partidas.length === 0) {
        let msg = 'As chaves serão geradas quando o organizador iniciar o campeonato.';
        if (c.status === 'andamento') msg = 'Nenhuma partida foi gerada ainda.';
        return `<div class="painel"><p class="vazio">${msg}</p></div>`;
    }

    const totalRodadas = Math.max(...E.partidas.map(p => p.rodada));

    if (c.formato === 'mata_mata') {
        let cols = '';
        for (let r = 1; r <= totalRodadas; r++) {
            const doRound = E.partidas.filter(p => p.rodada === r);
            cols += `<div class="coluna-chave"><h4>${escapeHTML(nomeRodada(r, totalRodadas))}</h4>${doRound.map(partidaHTML).join('')}</div>`;
        }
        return `<div class="painel"><h3>Chaveamento</h3><div class="bracket">${cols}</div></div>`;
    }

    let extra = '';
    if (c.formato === 'suico') {
        const max = totalRodadasSuico(E.inscritos.length);
        extra = `<p class="ajuda-painel">Sistema suíço: rodada ${totalRodadas} de ${max} recomendadas.</p>`;
        if (E.ehCriador && c.status === 'andamento' && totalRodadas < max) {
            extra += `<button class="btn-mini" data-acao="proxima-rodada">Gerar próxima rodada</button>`;
        }
    }
    let rodadas = '';
    for (let r = 1; r <= totalRodadas; r++) {
        const doRound = E.partidas.filter(p => p.rodada === r);
        rodadas += `<div class="rodada-bloco"><h4>Rodada ${r}</h4><div class="grade-partidas">${doRound.map(partidaHTML).join('')}</div></div>`;
    }
    return `${classificacaoHTML()}<div class="painel"><h3>Rodadas</h3>${extra}${rodadas}</div>`;
}

function abaParticipantesHTML() {
    if (E.inscritos.length === 0) return '<div class="painel"><p class="vazio">Ninguém se inscreveu ainda. Seja o primeiro!</p></div>';
    const cards = E.inscritos.map(id => `
        <div class="card-jogador">${avatarHTML(E.perfis[id], 44)}<span>${escapeHTML(nomeDe(id))}${id === E.camp.criador_id ? ' <small>(organizador)</small>' : ''}</span></div>`).join('');
    return `<div class="painel"><h3>${E.inscritos.length} de ${E.camp.vagas ?? '-'} vagas preenchidas</h3><div class="grade-jogadores">${cards}</div></div>`;
}

function abaAtualizacoesHTML() {
    let topo = '';
    if (E.ehCriador) topo = `<div class="painel"><button class="btn-card" data-acao="nova-atualizacao" style="max-width:320px">+ Publicar atualização</button></div>`;
    if (E.atualizacoes.length === 0) return topo + '<div class="painel"><p class="vazio">Nenhuma atualização publicada ainda.</p></div>';
    const itens = E.atualizacoes.map(a => `
        <article class="atualizacao">
            <div class="notif-topo"><strong>${escapeHTML(a.titulo)}</strong><small>${escapeHTML(formatarDataHora(a.created_at))}</small></div>
            <p class="texto-livre">${paraTexto(a.mensagem)}</p>
            ${E.ehCriador ? `<button class="btn-mini btn-mini-perigo" data-acao="apagar-atualizacao" data-id="${a.id}">Apagar</button>` : ''}
        </article>`).join('');
    return topo + `<div class="painel">${itens}</div>`;
}

function respostasHTML(id) {
    const d = E.dados[id];
    if (!d) return '<p class="ajuda-painel">Sem formulário (inscrição feita antes do novo formulário).</p>';
    const linhas = [];
    if (d.nickname) linhas.push(['Apelido', d.nickname]);
    if (d.id_jogo) linhas.push(['ID no jogo', d.id_jogo]);
    if (d.contato) linhas.push(['Contato', d.contato]);
    if (d.equipe) linhas.push(['Equipe', d.equipe]);
    Object.entries(d.extras || {}).forEach(([k, v]) => linhas.push([k, v || '—']));
    return `<dl class="lista-info">${linhas.map(([k, v]) => `<dt>${escapeHTML(k)}</dt><dd>${escapeHTML(v)}</dd>`).join('')}</dl>`;
}

function abaOrganizadorHTML() {
    const c = E.camp;
    const bt = [];
    if (c.status === 'inscricao') bt.push('<button class="btn-card" data-acao="iniciar">▶ Iniciar campeonato</button>');
    if (c.status === 'andamento') bt.push('<button class="btn-card" data-acao="finalizar">🏁 Finalizar campeonato</button>');
    if (c.status !== 'finalizado') bt.push(c.pausado
        ? '<button class="btn-card" data-acao="retomar">▶ Retomar campeonato</button>'
        : '<button class="btn-card btn-cinza" data-acao="pausar">⏸ Pausar campeonato</button>');
    if (c.status !== 'finalizado') bt.push('<button class="btn-card btn-cinza" data-acao="mudar-formato">🔀 Mudar formato</button>');
    bt.push(`<a class="btn-card btn-cinza" href="criar-campeonato.html?id=${c.id}">✏ Editar informações</a>`);
    bt.push('<button class="btn-card btn-cinza" data-acao="nova-atualizacao">📢 Publicar atualização</button>');
    bt.push('<button class="btn-card btn-cinza" data-acao="avisar-todos">✉ Avisar todos</button>');
    bt.push('<button class="btn-card btn-perigo" data-acao="excluir">🗑 Excluir campeonato</button>');

    const linhas = E.inscritos.length === 0
        ? '<p class="vazio">Nenhum participante inscrito.</p>'
        : E.inscritos.map(id => {
            const d = E.dados[id];
            const resumo = d ? [d.nickname, d.contato].filter(Boolean).join(' • ') : 'Sem formulário';
            return `
            <div class="linha-part">
                <div class="linha-part-topo">
                    <div class="linha-part-nome">${avatarHTML(E.perfis[id], 36)}
                        <div><strong>${escapeHTML(nomeDe(id))}</strong><br><small>${escapeHTML(resumo)}</small></div>
                    </div>
                    <div class="linha-camp-acoes">
                        <button class="btn-mini" data-acao="avisar" data-uid="${id}">Avisar</button>
                        ${c.status !== 'finalizado' && id !== c.criador_id ? `<button class="btn-mini btn-mini-perigo" data-acao="remover" data-uid="${id}">Remover</button>` : ''}
                    </div>
                </div>
                <details><summary>Ver respostas da inscrição</summary>${respostasHTML(id)}</details>
            </div>`;
        }).join('');

    return `
    <div class="painel">
        <h3>Painel do organizador</h3>
        <p class="ajuda-painel">Todas as mudanças importantes enviam um aviso (com o motivo) aos participantes.</p>
        <div class="acoes-grid">${bt.join('')}</div>
    </div>
    <div class="painel">
        <h3>Administrar participantes (${E.inscritos.length})</h3>
        ${linhas}
    </div>`;
}

function render() {
    if (!E.camp) return;
    document.title = `${E.camp.nome} - Copaweb`;
    const paineis = {
        geral: abaGeralHTML, chaves: abaChavesHTML, participantes: abaParticipantesHTML,
        atualizacoes: abaAtualizacoesHTML, organizador: abaOrganizadorHTML
    };
    if (E.aba === 'organizador' && !E.ehCriador) E.aba = 'geral';
    raiz.innerHTML = cabecalhoHTML() + avisoPausaHTML() + abasHTML() + `<div class="conteudo-aba">${paineis[E.aba]()}</div>`;
}

async function inscrever() {
    if (!E.uid) return;
    const c = E.camp;
    const perfil = E.perfis[E.uid] || {};
    const campos = [{ id: 'nickname', label: 'Nome de jogador / apelido', required: true, valor: perfil.nome || '' }];
    if (c.plataforma !== 'fisico') {
        campos.push({ id: 'id_jogo', label: 'ID ou usuário no jogo / plataforma', required: true, placeholder: 'Ex.: Nome#1234' });
    }
    campos.push({ id: 'contato', label: 'WhatsApp ou telefone', tipo: 'tel', required: true, ajuda: 'Visível apenas para você e para o organizador.' });
    campos.push({ id: 'equipe', label: 'Equipe / clã (opcional)' });
    const extras = Array.isArray(c.campos_extra) ? c.campos_extra : [];
    extras.forEach((txt, i) => {
        const obrigatorio = String(txt).trim().endsWith('*');
        campos.push({ id: 'extra_' + i, label: String(txt).replace(/\*+$/, '').trim(), required: obrigatorio });
    });
    campos.push({ id: 'aceite', label: 'Li e aceito as regras do campeonato', tipo: 'checkbox', required: true });

    const v = await dialogo({
        titulo: `Inscrição: ${c.nome}`,
        descricao: c.regras ? `Regras: ${c.regras.length > 350 ? c.regras.slice(0, 350) + '…' : c.regras}` : 'Preencha seus dados para confirmar a inscrição.',
        campos, confirmar: 'Confirmar inscrição'
    });
    if (!v) return;

    await executar(async () => {
        const { error } = await supabase.from('inscricoes').insert({ usuario_id: E.uid, campeonato_id: campId });
        if (error) { mostrarToast(error.message, 'erro'); return; }

        const respostasExtras = {};
        extras.forEach((txt, i) => { respostasExtras[String(txt).replace(/\*+$/, '').trim()] = v['extra_' + i] || ''; });
        const dados = { nickname: v.nickname, id_jogo: v.id_jogo || '', contato: v.contato, equipe: v.equipe || '', extras: respostasExtras };
        const { error: e2 } = await supabase.from('inscricao_dados')
            .upsert({ usuario_id: E.uid, campeonato_id: campId, dados });
        if (e2) {
            await supabase.from('inscricoes').delete().eq('usuario_id', E.uid).eq('campeonato_id', campId);
            mostrarToast('Erro ao salvar o formulário: ' + e2.message, 'erro');
            return;
        }
        mostrarToast('Inscrição realizada com sucesso!', 'sucesso');
    });
}

async function cancelarInscricao() {
    const ok = await confirmarAcao({
        titulo: 'Cancelar inscrição?',
        mensagem: `Você vai perder sua vaga em "${(E.camp && E.camp.nome) || 'este campeonato'}". Se as inscrições ainda estiverem abertas, poderá se inscrever de novo.`,
        confirmar: 'Cancelar inscrição',
        cancelar: 'Manter inscrição',
        tipo: 'perigo',
        icone: 'usuario'
    });
    if (!ok) return;
    await executar(async () => {
        const { error } = await supabase.from('inscricoes').delete().eq('usuario_id', E.uid).eq('campeonato_id', campId);
        if (error) { mostrarToast('Erro ao cancelar: ' + error.message, 'erro'); return; }
        mostrarToast('Inscrição cancelada.', 'sucesso');
    });
}

async function iniciar() {
    const c = E.camp;
    if (c.pausado) { mostrarToast('Retome o campeonato antes de iniciá-lo.', 'erro'); return; }
    if (E.inscritos.length < 2) { mostrarToast('É preciso ter pelo menos 2 participantes.', 'erro'); return; }
    const v = await dialogo({
        titulo: 'Iniciar campeonato',
        descricao: `Serão geradas as chaves no formato "${rotulo(FORMATOS, c.formato)}" com ${E.inscritos.length} participantes. Depois de iniciado, ninguém mais poderá se inscrever.`,
        campos: [{ id: 'msg', label: 'Mensagem aos participantes (opcional)', tipo: 'textarea' }],
        confirmar: 'Iniciar agora'
    });
    if (!v) return;
    await executar(async () => {
        const erro = await substituirPartidas(gerarPartidas(c.formato, E.inscritos));
        if (erro) { mostrarToast('Erro ao gerar chaves: ' + erro.message, 'erro'); return; }
        if (!await atualizarCampeonato({ status: 'andamento' })) return;
        const msg = 'As chaves foram geradas. Confira seus confrontos na página do campeonato.' + (v.msg ? `\n\n${v.msg}` : '');
        await notificar(E.inscritos, 'Campeonato iniciado!', msg, 'inicio');
        await publicarAtualizacao('Campeonato iniciado', msg);
        mostrarToast('Campeonato iniciado!', 'sucesso');
        E.aba = 'chaves';
    });
}

async function pausar() {
    const v = await dialogo({
        titulo: 'Pausar campeonato',
        descricao: 'Os participantes serão avisados do motivo. Inscrições e lançamento de resultados ficam suspensos até você retomar.',
        campos: [
            { id: 'motivo', label: 'Motivo', tipo: 'select', required: true, opcoes: MOTIVOS_PAUSA.map(m => [m, m]) },
            { id: 'detalhes', label: 'Detalhes (opcional)', tipo: 'textarea' },
            { id: 'retorno', label: 'Previsão de retorno (opcional)', tipo: 'date' }
        ],
        confirmar: 'Pausar e avisar'
    });
    if (!v) return;
    const motivo = v.motivo + (v.detalhes ? ` — ${v.detalhes}` : '');
    await executar(async () => {
        if (!await atualizarCampeonato({ pausado: true, pausa_motivo: motivo, pausa_retorno: v.retorno || null })) return;
        const msg = `O organizador pausou o campeonato.\nMotivo: ${motivo}` + (v.retorno ? `\nRetorno previsto: ${formatarData(v.retorno)}` : '');
        const n = await notificar(E.inscritos, 'Campeonato pausado', msg, 'pausa');
        await publicarAtualizacao('Campeonato pausado', msg);
        mostrarToast(`Campeonato pausado. ${n} participante(s) avisado(s).`, 'sucesso');
    });
}

async function retomar() {
    const v = await dialogo({
        titulo: 'Retomar campeonato',
        campos: [{ id: 'msg', label: 'Mensagem aos participantes (opcional)', tipo: 'textarea' }],
        confirmar: 'Retomar e avisar'
    });
    if (!v) return;
    await executar(async () => {
        if (!await atualizarCampeonato({ pausado: false, pausa_motivo: null, pausa_retorno: null })) return;
        const msg = 'O campeonato foi retomado.' + (v.msg ? `\n${v.msg}` : '');
        const n = await notificar(E.inscritos, 'Campeonato retomado', msg, 'pausa');
        await publicarAtualizacao('Campeonato retomado', msg);
        mostrarToast(`Campeonato retomado. ${n} participante(s) avisado(s).`, 'sucesso');
    });
}

async function finalizar() {
    const pendentes = E.partidas.filter(p => p.status !== 'finalizada' && !p.bye).length;
    const campos = [{ id: 'msg', label: 'Mensagem final (opcional)', tipo: 'textarea' }];
    if (pendentes > 0) campos.push({ id: 'forcar', label: `Ainda há ${pendentes} partida(s) pendente(s). Finalizar mesmo assim.`, tipo: 'checkbox', required: true });
    const v = await dialogo({ titulo: 'Finalizar campeonato', descricao: 'O campeonato passará para "Finalizado" e o ranking ficará disponível.', campos, confirmar: 'Finalizar' });
    if (!v) return;
    await executar(async () => {
        if (!await atualizarCampeonato({ status: 'finalizado', pausado: false, pausa_motivo: null, pausa_retorno: null })) return;
        const campeao = descobrirCampeao(E.camp.formato, E.inscritos, E.partidas);
        const msg = 'O campeonato foi finalizado.' + (campeao ? ` Campeão: ${nomeDe(campeao)}.` : '') + (v.msg ? `\n${v.msg}` : '');
        await notificar(E.inscritos, 'Campeonato finalizado', msg, 'fim');
        await publicarAtualizacao('Campeonato finalizado', msg);
        mostrarToast('Campeonato finalizado.', 'sucesso');
    });
}

async function mudarFormato() {
    const c = E.camp;
    const temPartidas = E.partidas.length > 0;
    const campos = [
        { id: 'formato', label: 'Novo formato', tipo: 'select', required: true, valor: c.formato, opcoes: FORMATOS.map(f => [f[0], f[1]]) },
        { id: 'motivo', label: 'Motivo da mudança (os participantes serão avisados)', tipo: 'textarea', required: true, placeholder: 'Ex.: número de inscritos diferente do esperado' }
    ];
    if (temPartidas) campos.push({ id: 'ciente', label: 'Estou ciente: as chaves e resultados atuais serão apagados e geradas novamente.', tipo: 'checkbox', required: true });
    const v = await dialogo({
        titulo: 'Mudar formato do campeonato',
        descricao: `Formato atual: ${rotulo(FORMATOS, c.formato)}.`,
        campos, confirmar: 'Mudar formato e avisar',
        validar: (vals) => vals.formato === c.formato ? 'Escolha um formato diferente do atual.' : ''
    });
    if (!v) return;
    if (temPartidas && E.inscritos.length < 2) { mostrarToast('É preciso ter pelo menos 2 participantes para gerar novas chaves.', 'erro'); return; }

    await executar(async () => {
        if (temPartidas) {
            const erro = await substituirPartidas(gerarPartidas(v.formato, E.inscritos));
            if (erro) { mostrarToast('Erro ao gerar as novas chaves: ' + erro.message, 'erro'); return; }
        }
        if (!await atualizarCampeonato({ formato: v.formato })) return;
        const msg = `O formato mudou de "${rotulo(FORMATOS, c.formato)}" para "${rotulo(FORMATOS, v.formato)}".\nMotivo: ${v.motivo}` +
            (temPartidas ? '\nAs chaves foram geradas novamente e os resultados anteriores foram descartados.' : '');
        const n = await notificar(E.inscritos, 'Formato alterado', msg, 'formato');
        await publicarAtualizacao('Formato alterado', msg);
        mostrarToast(`Formato alterado. ${n} participante(s) avisado(s).`, 'sucesso');
    });
}

async function excluir() {
    const v = await dialogo({
        titulo: 'Excluir campeonato',
        descricao: 'Esta ação é permanente: inscrições, chaves e atualizações serão apagadas. Os participantes serão avisados.',
        campos: [
            { id: 'motivo', label: 'Motivo', tipo: 'select', required: true, opcoes: ['Poucos inscritos', 'Problemas de organização', 'Conflito de datas', 'Campeonato criado por engano', 'Outro motivo'].map(m => [m, m]) },
            { id: 'detalhes', label: 'Detalhes (opcional)', tipo: 'textarea' },
            { id: 'ciente', label: 'Entendo que não é possível desfazer.', tipo: 'checkbox', required: true }
        ],
        confirmar: 'Excluir definitivamente', perigo: true
    });
    if (!v) return;
    E.ocupado = true;
    const motivo = v.motivo + (v.detalhes ? ` — ${v.detalhes}` : '');
    await notificar(E.inscritos, 'Campeonato cancelado', `O organizador excluiu este campeonato.\nMotivo: ${motivo}`, 'cancelamento');
    const { error } = await supabase.from('campeonatos').delete().eq('id', campId);
    E.ocupado = false;
    if (error) { mostrarToast('Erro ao excluir: ' + error.message, 'erro'); return; }
    mostrarToast('Campeonato excluído.', 'sucesso');
    setTimeout(() => { window.location.href = 'areausuario.html'; }, 1000);
}

async function novaAtualizacao() {
    const v = await dialogo({
        titulo: 'Publicar atualização',
        descricao: 'Aparece na aba "Atualizações" do campeonato.',
        campos: [
            { id: 'titulo', label: 'Título', required: true, placeholder: 'Ex.: Horário das partidas' },
            { id: 'mensagem', label: 'Mensagem', tipo: 'textarea', linhas: 5, required: true },
            { id: 'avisar', label: 'Enviar aviso aos participantes', tipo: 'checkbox', valor: true }
        ],
        confirmar: 'Publicar'
    });
    if (!v) return;
    await executar(async () => {
        await publicarAtualizacao(v.titulo, v.mensagem);
        let n = 0;
        if (v.avisar) n = await notificar(E.inscritos, v.titulo, v.mensagem, 'atualizacao');
        mostrarToast(v.avisar ? `Atualização publicada. ${n} participante(s) avisado(s).` : 'Atualização publicada.', 'sucesso');
        E.aba = 'atualizacoes';
    });
}

async function apagarAtualizacao(id) {
    const ok = await confirmarAcao({
        titulo: 'Apagar atualização?',
        mensagem: 'Ela deixará de aparecer para todos os participantes. Essa ação não pode ser desfeita.',
        confirmar: 'Apagar atualização',
        cancelar: 'Voltar',
        tipo: 'perigo'
    });
    if (!ok) return;
    await executar(async () => {
        const { error } = await supabase.from('atualizacoes').delete().eq('id', id);
        if (error) mostrarToast('Erro: ' + error.message, 'erro');
    });
}

async function avisarTodos() {
    const v = await dialogo({
        titulo: 'Avisar todos os participantes',
        campos: [
            { id: 'titulo', label: 'Assunto', required: true },
            { id: 'mensagem', label: 'Mensagem', tipo: 'textarea', linhas: 4, required: true },
            { id: 'publicar', label: 'Publicar também na aba Atualizações', tipo: 'checkbox' }
        ],
        confirmar: 'Enviar aviso'
    });
    if (!v) return;
    await executar(async () => {
        const n = await notificar(E.inscritos, v.titulo, v.mensagem, 'aviso');
        if (v.publicar) await publicarAtualizacao(v.titulo, v.mensagem);
        mostrarToast(`Aviso enviado para ${n} participante(s).`, 'sucesso');
    });
}

async function avisarUm(uid) {
    const v = await dialogo({
        titulo: `Avisar ${nomeDe(uid)}`,
        campos: [
            { id: 'titulo', label: 'Assunto', required: true },
            { id: 'mensagem', label: 'Mensagem', tipo: 'textarea', linhas: 4, required: true }
        ],
        confirmar: 'Enviar'
    });
    if (!v) return;
    await executar(async () => {
        const n = await notificar([uid], v.titulo, v.mensagem, 'aviso');
        if (n) mostrarToast('Aviso enviado.', 'sucesso');
    });
}

async function removerParticipante(uid) {
    const c = E.camp;
    const emAndamento = c.status === 'andamento';
    const campos = [
        { id: 'motivo', label: 'Motivo da remoção', tipo: 'select', required: true, opcoes: MOTIVOS_REMOCAO.map(m => [m, m]) },
        { id: 'detalhes', label: 'Detalhes para o jogador (opcional)', tipo: 'textarea' }
    ];
    if (emAndamento) campos.push({ id: 'avisarOutros', label: 'Avisar os demais participantes sobre a mudança', tipo: 'checkbox', valor: true });
    const v = await dialogo({
        titulo: `Remover ${nomeDe(uid)}`,
        descricao: 'O jogador será avisado com o motivo.' + (emAndamento ? ' As partidas pendentes dele serão decididas por W.O. a favor dos adversários.' : ''),
        campos, confirmar: 'Remover e avisar', perigo: true
    });
    if (!v) return;
    const motivo = v.motivo + (v.detalhes ? ` — ${v.detalhes}` : '');

    await executar(async () => {
        const { error } = await supabase.from('inscricoes').delete().eq('usuario_id', uid).eq('campeonato_id', campId);
        if (error) { mostrarToast('Erro ao remover: ' + error.message, 'erro'); return; }

        let avisoChaves = false;
        const pend = E.partidas.filter(p => p.status === 'pendente' && (p.jogador1_id === uid || p.jogador2_id === uid));
        for (const p of pend) {
            const oponente = p.jogador1_id === uid ? p.jogador2_id : p.jogador1_id;
            if (oponente) {
                const e = await gravarResultado(p, 0, 0, oponente, true);
                if (e) mostrarToast('Erro ao registrar W.O.: ' + e.message, 'erro');
                await notificar([oponente], 'Vitória por W.O.', `${nomeDe(uid)} foi removido do campeonato. Você venceu por W.O.`, 'resultado');
            } else {
                const campo = p.jogador1_id === uid ? 'jogador1_id' : 'jogador2_id';
                await supabase.from('partidas').update({ [campo]: null }).eq('id', p.id);
                avisoChaves = true;
            }
        }

        await notificar([uid], 'Você foi removido do campeonato', `Motivo: ${motivo}`, 'remocao');
        if (v.avisarOutros) {
            const outros = E.inscritos.filter(id => id !== uid);
            await notificar(outros, 'Mudança nos participantes', `${nomeDe(uid)} foi removido do campeonato.\nMotivo: ${motivo}` +
                (pend.length ? '\nAs partidas pendentes dele foram decididas por W.O.' : ''), 'remocao');
        }
        mostrarToast('Participante removido e avisado.', 'sucesso');
        if (avisoChaves) mostrarToast('Há confrontos futuros sem adversário definido. Se necessário, use "Mudar formato" para regerar as chaves.', 'erro');
    });
}

async function gravarResultado(p, placar1, placar2, vencedor, wo) {
    const { error } = await supabase.from('partidas')
        .update({ placar1, placar2, vencedor_id: vencedor, status: 'finalizada', wo }).eq('id', p.id);
    if (error) return error;
    if (E.camp.formato === 'mata_mata') {
        const prox = E.partidas.find(q => q.rodada === p.rodada + 1 && q.posicao === Math.floor(p.posicao / 2));
        if (prox) {
            const campo = p.posicao % 2 === 0 ? 'jogador1_id' : 'jogador2_id';
            const { error: e2 } = await supabase.from('partidas').update({ [campo]: vencedor }).eq('id', prox.id);
            if (e2) return e2;
        }
    }
    return null;
}

async function lancarResultado(idPartida) {
    const c = E.camp;
    if (c.pausado) { mostrarToast('O campeonato está pausado. Retome para lançar resultados.', 'erro'); return; }
    const p = E.partidas.find(x => x.id === idPartida);
    if (!p) return;

    if (c.formato === 'mata_mata' && p.status === 'finalizada') {
        const prox = E.partidas.find(q => q.rodada === p.rodada + 1 && q.posicao === Math.floor(p.posicao / 2));
        if (prox && prox.status === 'finalizada' && !prox.bye) {
            mostrarToast('A partida seguinte já foi decidida. Corrija-a primeiro.', 'erro');
            return;
        }
    }

    const n1 = nomeDe(p.jogador1_id), n2 = nomeDe(p.jogador2_id);
    let tipoInicial = 'normal';
    if (p.wo) tipoInicial = p.vencedor_id === p.jogador1_id ? 'wo1' : 'wo2';

    const v = await dialogo({
        titulo: `${n1} x ${n2}`,
        descricao: c.formato === 'mata_mata' ? 'Eliminatória: não é permitido empate.' : 'Empates são permitidos neste formato.',
        campos: [
            { id: 'tipo', label: 'Tipo de resultado', tipo: 'select', valor: tipoInicial, opcoes: [['normal', 'Resultado normal'], ['wo1', `W.O. — vitória de ${n1}`], ['wo2', `W.O. — vitória de ${n2}`]] },
            { id: 'p1', label: `Placar de ${n1}`, tipo: 'number', min: 0, valor: p.placar1 ?? '' },
            { id: 'p2', label: `Placar de ${n2}`, tipo: 'number', min: 0, valor: p.placar2 ?? '' }
        ],
        confirmar: 'Salvar resultado',
        validar: (vals) => {
            if (vals.tipo !== 'normal') return '';
            if (vals.p1 === '' || vals.p2 === '') return 'Informe os dois placares.';
            if (Number(vals.p1) < 0 || Number(vals.p2) < 0) return 'Placares não podem ser negativos.';
            if (c.formato === 'mata_mata' && Number(vals.p1) === Number(vals.p2)) return 'Na eliminatória não pode haver empate. Informe o vencedor.';
            return '';
        }
    });
    if (!v) return;

    let p1 = 0, p2 = 0, vencedor = null, wo = false;
    if (v.tipo === 'wo1') { vencedor = p.jogador1_id; wo = true; }
    else if (v.tipo === 'wo2') { vencedor = p.jogador2_id; wo = true; }
    else {
        p1 = Number(v.p1); p2 = Number(v.p2);
        vencedor = p1 > p2 ? p.jogador1_id : (p2 > p1 ? p.jogador2_id : null);
    }

    await executar(async () => {
        const erro = await gravarResultado(p, p1, p2, vencedor, wo);
        if (erro) { mostrarToast('Erro ao salvar: ' + erro.message, 'erro'); return; }
        const texto = wo ? `Vitória por W.O. de ${nomeDe(vencedor)} (${n1} x ${n2}).` : `${n1} ${p1} x ${p2} ${n2}`;
        await notificar([p.jogador1_id, p.jogador2_id], p.status === 'finalizada' ? 'Resultado corrigido' : 'Resultado registrado', texto, 'resultado');
        mostrarToast('Resultado salvo.', 'sucesso');
    });
}

async function proximaRodada() {
    if (E.camp.pausado) { mostrarToast('O campeonato está pausado.', 'erro'); return; }
    const ultima = Math.max(...E.partidas.map(p => p.rodada));
    if (E.partidas.some(p => p.rodada === ultima && p.status !== 'finalizada')) {
        mostrarToast('Finalize todos os jogos da rodada atual antes de gerar a próxima.', 'erro');
        return;
    }
    await executar(async () => {
        const novas = gerarProximaRodadaSuico(E.inscritos, E.partidas);
        if (novas.length === 0) { mostrarToast('Não foi possível gerar a rodada.', 'erro'); return; }
        const { error } = await supabase.from('partidas').insert(novas.map(p => ({ ...p, campeonato_id: campId })));
        if (error) { mostrarToast('Erro: ' + error.message, 'erro'); return; }
        await notificar(E.inscritos, `Rodada ${ultima + 1} disponível`, 'Os novos confrontos do sistema suíço já estão na aba de rodadas.', 'rodada');
        mostrarToast(`Rodada ${ultima + 1} gerada.`, 'sucesso');
    });
}

raiz.addEventListener('click', (e) => {
    const el = e.target.closest('[data-acao]');
    if (!el) return;
    const acao = el.dataset.acao;
    switch (acao) {
        case 'aba':
            E.aba = el.dataset.aba;
            history.replaceState(null, '', '#' + E.aba);
            render();
            break;
        case 'inscrever': inscrever(); break;
        case 'cancelar-inscricao': cancelarInscricao(); break;
        case 'iniciar': iniciar(); break;
        case 'pausar': pausar(); break;
        case 'retomar': retomar(); break;
        case 'finalizar': finalizar(); break;
        case 'mudar-formato': mudarFormato(); break;
        case 'excluir': excluir(); break;
        case 'nova-atualizacao': novaAtualizacao(); break;
        case 'apagar-atualizacao': apagarAtualizacao(Number(el.dataset.id)); break;
        case 'avisar-todos': avisarTodos(); break;
        case 'avisar': avisarUm(el.dataset.uid); break;
        case 'remover': removerParticipante(el.dataset.uid); break;
        case 'resultado': lancarResultado(Number(el.dataset.id)); break;
        case 'proxima-rodada': proximaRodada(); break;
    }
});

async function iniciarPagina() {
    if (!campId) { raiz.innerHTML = '<p class="vazio-pagina">Campeonato não informado.</p>'; return; }
    const { data: { session } } = await supabase.auth.getSession();
    E.uid = session?.user?.id || null;

    const hash = window.location.hash.replace('#', '');
    if (ABAS_VALIDAS.includes(hash)) E.aba = hash;

    const ok = await carregar();
    if (!ok) { raiz.innerHTML = '<p class="vazio-pagina">Campeonato não encontrado. Ele pode ter sido excluído pelo organizador.</p>'; return; }
    render();

    setInterval(async () => {
        if (E.ocupado || document.querySelector('.modal-overlay.ativo')) return;
        await recarregar();
    }, 45000);
}

iniciarPagina();
