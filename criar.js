import { supabase } from './supabase.js?v=7';
import { mostrarToast } from './copaweb.js?v=7';
import {
    PLATAFORMAS, TIPOS, FORMATOS,
    rotulo, rotuloJogo, opcoesJogoHTML, opcoesSimplesHTML, formatarData
} from './catalogo.js?v=7';

const form = document.getElementById('form-campeonato');
const idEdicao = Number(new URLSearchParams(window.location.search).get('id')) || null;

const el = (id) => document.getElementById(id);
let campOriginal = null;
let inscritosIds = [];
let uid = null;

function atualizarAjudaFormato() {
    const f = FORMATOS.find(x => x[0] === el('c-formato').value);
    el('ajuda-formato').textContent = f ? f[2] : '';
}

function atualizarLocal() {
    el('grupo-local').style.display = el('c-tipo').value === 'presencial' ? '' : 'none';
}

function descreverAlteracoes(antes, depois) {
    const nomes = {
        nome: 'Nome', jogo: 'Modalidade', plataforma: 'Plataforma', tipo: 'Tipo',
        vagas: 'Vagas', data_inicio: 'Data de início', local: 'Local', descricao: 'Descrição', regras: 'Regras'
    };
    const fmt = (campo, v) => {
        if (v === null || v === undefined || v === '') return 'não definido';
        if (campo === 'jogo') return rotuloJogo(v);
        if (campo === 'plataforma') return rotulo(PLATAFORMAS, v);
        if (campo === 'tipo') return rotulo(TIPOS, v);
        if (campo === 'data_inicio') return formatarData(v);
        if (campo === 'descricao' || campo === 'regras') return 'atualizada';
        return String(v);
    };
    const linhas = [];
    Object.keys(nomes).forEach(campo => {
        const a = antes[campo] ?? '';
        const b = depois[campo] ?? '';
        if (String(a) !== String(b)) {
            linhas.push(campo === 'descricao' || campo === 'regras'
                ? `• ${nomes[campo]}: atualizada`
                : `• ${nomes[campo]}: ${fmt(campo, antes[campo])} → ${fmt(campo, depois[campo])}`);
        }
    });
    return linhas;
}

async function iniciar() {
    const { data: { session } } = await supabase.auth.getSession();
    if (!session) {
        const volta = encodeURIComponent('criar-campeonato.html' + window.location.search);
        window.location.href = `login.html?volta=${volta}`;
        return;
    }
    uid = session.user.id;

    el('c-jogo').innerHTML = opcoesJogoHTML(null);
    el('c-plataforma').innerHTML = opcoesSimplesHTML(PLATAFORMAS);
    el('c-tipo').innerHTML = opcoesSimplesHTML(TIPOS);
    el('c-formato').innerHTML = opcoesSimplesHTML(FORMATOS);
    el('c-formato').addEventListener('change', atualizarAjudaFormato);
    el('c-tipo').addEventListener('change', atualizarLocal);

    if (idEdicao) {
        const { data: camp } = await supabase.from('campeonatos').select('*').eq('id', idEdicao).maybeSingle();
        if (!camp) { mostrarToast('Campeonato não encontrado.', 'erro'); setTimeout(() => window.location.href = '../index.html', 1500); return; }
        if (camp.criador_id !== uid) { mostrarToast('Apenas o organizador pode editar este campeonato.', 'erro'); setTimeout(() => window.location.href = `campeonato.html?id=${idEdicao}`, 1500); return; }
        campOriginal = camp;

        const { data: insc } = await supabase.from('inscricoes').select('usuario_id').eq('campeonato_id', idEdicao);
        inscritosIds = (insc || []).map(i => i.usuario_id);

        el('c-jogo').innerHTML = opcoesJogoHTML(camp.jogo);
        el('c-plataforma').innerHTML = opcoesSimplesHTML(PLATAFORMAS, camp.plataforma);
        el('c-tipo').innerHTML = opcoesSimplesHTML(TIPOS, camp.tipo);
        el('c-formato').innerHTML = opcoesSimplesHTML(FORMATOS, camp.formato);

        el('titulo-pagina').textContent = 'Editar campeonato';
        el('btn-salvar-camp').textContent = 'Salvar alterações';
        el('c-nome').value = camp.nome || '';
        el('c-jogo').value = camp.jogo || '';
        el('c-plataforma').value = camp.plataforma || '';
        el('c-tipo').value = camp.tipo || 'online';
        el('c-formato').value = camp.formato || 'mata_mata';
        el('c-formato').disabled = true;
        el('aviso-formato').style.display = '';
        el('c-vagas').value = camp.vagas ?? '';
        el('c-data').value = camp.data_inicio || '';
        el('c-local').value = camp.local || '';
        el('c-descricao').value = camp.descricao || '';
        el('c-regras').value = camp.regras || '';
        el('c-extras').value = (Array.isArray(camp.campos_extra) ? camp.campos_extra : []).join('\n');
        el('bloco-aviso-edicao').style.display = '';
        el('link-voltar-camp').href = `campeonato.html?id=${idEdicao}`;
        el('link-voltar-camp').textContent = '← Voltar para o campeonato';
    }
    atualizarAjudaFormato();
    atualizarLocal();
}

form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = el('btn-salvar-camp');

    const vagas = Number(el('c-vagas').value);
    if (!Number.isInteger(vagas) || vagas < 2 || vagas > 512) { mostrarToast('Informe um número de vagas entre 2 e 512.', 'erro'); return; }
    if (idEdicao && vagas < inscritosIds.length) {
        mostrarToast(`Já existem ${inscritosIds.length} inscritos. Remova participantes antes de reduzir as vagas para ${vagas}.`, 'erro');
        return;
    }

    const extras = el('c-extras').value.split('\n').map(s => s.trim()).filter(Boolean).slice(0, 10);

    const dados = {
        nome: el('c-nome').value.trim(),
        jogo: el('c-jogo').value,
        plataforma: el('c-plataforma').value,
        tipo: el('c-tipo').value,
        vagas,
        data_inicio: el('c-data').value || null,
        local: el('c-tipo').value === 'presencial' ? (el('c-local').value.trim() || null) : null,
        descricao: el('c-descricao').value.trim() || null,
        regras: el('c-regras').value.trim() || null,
        campos_extra: extras
    };
    if (!dados.nome) { mostrarToast('Informe o nome do campeonato.', 'erro'); return; }
    if (dados.tipo === 'presencial' && !dados.local) { mostrarToast('Informe o local do campeonato presencial.', 'erro'); return; }

    btn.disabled = true;

    if (!idEdicao) {
        const { data, error } = await supabase.from('campeonatos')
            .insert({ ...dados, formato: el('c-formato').value, status: 'inscricao', criador_id: uid })
            .select('id').single();
        btn.disabled = false;
        if (error) { mostrarToast('Erro ao criar: ' + error.message, 'erro'); return; }
        mostrarToast('Campeonato criado!', 'sucesso');
        setTimeout(() => { window.location.href = `campeonato.html?id=${data.id}#organizador`; }, 900);
        return;
    }

    const mudancas = descreverAlteracoes(campOriginal, dados);
    const motivo = el('c-motivo').value.trim();
    const avisar = el('c-avisar').checked;

    if (mudancas.length > 0 && inscritosIds.length > 0 && avisar && !motivo) {
        btn.disabled = false;
        mostrarToast('Informe o motivo da alteração para avisar os participantes.', 'erro');
        el('c-motivo').focus();
        return;
    }

    const { error } = await supabase.from('campeonatos')
        .update({ ...dados, atualizado_em: new Date().toISOString() }).eq('id', idEdicao);
    if (error) { btn.disabled = false; mostrarToast('Erro ao salvar: ' + error.message, 'erro'); return; }

    if (mudancas.length > 0) {
        const mensagem = `O organizador alterou o campeonato:\n${mudancas.join('\n')}` + (motivo ? `\nMotivo: ${motivo}` : '');
        await supabase.from('atualizacoes').insert({ campeonato_id: idEdicao, autor_id: uid, titulo: 'Informações atualizadas', mensagem });
        if (avisar) {
            const rows = inscritosIds.filter(id => id !== uid).map(id => ({
                usuario_id: id, campeonato_id: idEdicao, tipo: 'edicao',
                titulo: `${dados.nome}: informações alteradas`, mensagem
            }));
            if (rows.length) {
                const { error: errN } = await supabase.from('notificacoes').insert(rows);
                if (errN) mostrarToast('Salvo, mas não foi possível avisar os participantes: ' + errN.message, 'erro');
            }
        }
    }
    btn.disabled = false;
    mostrarToast('Alterações salvas!', 'sucesso');
    setTimeout(() => { window.location.href = `campeonato.html?id=${idEdicao}`; }, 900);
});

iniciar();
