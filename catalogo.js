import { supabase } from './supabase.js?v=9';

export const JOGOS = [
    {
        grupo: 'Esports',
        itens: [
            ['lol', 'League of Legends'],
            ['valorant', 'Valorant'],
            ['cs2', 'Counter-Strike 2'],
            ['freefire', 'Free Fire'],
            ['fortnite', 'Fortnite'],
            ['fifa', 'EA FC (FIFA)'],
            ['rocketleague', 'Rocket League'],
            ['clashroyale', 'Clash Royale'],
            ['codmobile', 'Call of Duty Mobile'],
            ['dota2', 'Dota 2'],
            ['luta', 'Jogos de luta (Street Fighter, Tekken...)']
        ]
    },
    {
        grupo: 'Esportes',
        itens: [
            ['futebol', 'Futebol'],
            ['futsal', 'Futsal'],
            ['basquete', 'Basquete'],
            ['volei', 'Vôlei'],
            ['handebol', 'Handebol'],
            ['tenis_mesa', 'Tênis de mesa'],
            ['beach_tennis', 'Beach tennis'],
            ['padel', 'Padel']
        ]
    },
    {
        grupo: 'Jogos de mesa',
        itens: [
            ['xadrez', 'Xadrez'],
            ['damas', 'Damas'],
            ['truco', 'Truco'],
            ['domino', 'Dominó'],
            ['sinuca', 'Sinuca']
        ]
    }
];

export const PLATAFORMAS = [
    ['pc', 'PC'],
    ['console', 'Console'],
    ['mobile', 'Mobile'],
    ['fisico', 'Físico (sem plataforma digital)']
];

export const TIPOS = [
    ['online', 'Online'],
    ['presencial', 'Presencial']
];

export const STATUS = [
    ['inscricao', 'Inscrições Abertas'],
    ['andamento', 'Em Andamento'],
    ['finalizado', 'Finalizado']
];

export const FORMATOS = [
    ['mata_mata', 'Eliminatória simples (mata-mata)', 'Quem perde está fora. Os vencedores avançam até a final.'],
    ['pontos_corridos', 'Pontos corridos (turno único)', 'Todos jogam contra todos uma vez. Vitória = 3 pts, empate = 1 pt.'],
    ['pontos_corridos_ida_volta', 'Pontos corridos (ida e volta)', 'Todos jogam contra todos duas vezes (turno e returno).'],
    ['suico', 'Sistema suíço', 'Rodadas pré-definidas; a cada rodada você enfrenta alguém com pontuação parecida. Ninguém é eliminado.']
];

export const MOTIVOS_PAUSA = [
    'Problemas técnicos na plataforma/servidor',
    'Atraso ou ausência de participantes',
    'Intervalo entre fases',
    'Feriado ou indisponibilidade do organizador',
    'Revisão de regras ou de resultados',
    'Outro motivo'
];

export const MOTIVOS_REMOCAO = [
    'Descumprimento das regras',
    'Dados da inscrição inválidos ou incompletos',
    'Falta de contato / ausência',
    'Conduta antidesportiva',
    'Inscrição duplicada',
    'Reorganização do campeonato',
    'Outro motivo'
];

export function rotulo(lista, valor) {
    const item = lista.find(i => i[0] === valor);
    return item ? item[1] : (valor || '');
}

export function rotuloJogo(valor) {
    for (const g of JOGOS) {
        const item = g.itens.find(i => i[0] === valor);
        if (item) return item[1];
    }
    return valor || '';
}

export function escapeHTML(valor) {
    return String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

export function opcoesJogoHTML(valorAtual) {
    let html = '';
    let achou = false;
    JOGOS.forEach(g => {
        html += `<optgroup label="${escapeHTML(g.grupo)}">`;
        g.itens.forEach(([v, n]) => {
            if (v === valorAtual) achou = true;
            html += `<option value="${v}">${escapeHTML(n)}</option>`;
        });
        html += '</optgroup>';
    });
    if (valorAtual && !achou) {
        html = `<option value="${escapeHTML(valorAtual)}">${escapeHTML(valorAtual)} (valor antigo)</option>` + html;
    }
    return html;
}

export function opcoesSimplesHTML(lista, valorAtual) {
    let html = '';
    let achou = false;
    lista.forEach(([v, n]) => { if (v === valorAtual) achou = true; html += `<option value="${v}">${escapeHTML(n)}</option>`; });
    if (valorAtual && !achou) html = `<option value="${escapeHTML(valorAtual)}">${escapeHTML(valorAtual)} (valor antigo)</option>` + html;
    return html;
}

export function preencherFiltro(select, textoTodos, valorTodos, opcoesHTML) {
    if (!select) return;
    select.innerHTML = `<option value="${valorTodos}">${textoTodos}</option>` + opcoesHTML;
}

export function iniciais(nome) {
    return String(nome || '?').split(' ').filter(Boolean).map(n => n[0]).join('').substring(0, 2).toUpperCase() || '?';
}

export function avatarHTML(perfil, tam = 32) {
    const nome = perfil?.nome || 'Jogador';
    const estilo = `width:${tam}px;height:${tam}px;font-size:${Math.round(tam * 0.38)}px;`;
    if (perfil?.avatar_url) {
        return `<img class="av" src="${escapeHTML(perfil.avatar_url)}" alt="${escapeHTML(nome)}" style="${estilo}" loading="lazy">`;
    }
    return `<span class="av av-ini" style="${estilo}">${escapeHTML(iniciais(nome))}</span>`;
}

export async function buscarPerfis(ids) {
    const unicos = [...new Set((ids || []).filter(Boolean))];
    if (unicos.length === 0) return {};
    const { data, error } = await supabase.from('profiles').select('id, nome, avatar_url').in('id', unicos);
    if (error) { console.error('Erro ao buscar perfis:', error); return {}; }
    const mapa = {};
    (data || []).forEach(p => { mapa[p.id] = p; });
    return mapa;
}

export function formatarData(iso) {
    if (!iso) return '';
    const d = new Date(iso.length === 10 ? iso + 'T12:00:00' : iso);
    return d.toLocaleDateString('pt-BR');
}

export function formatarDataHora(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

export function nomeRodada(rodada, totalRodadas) {
    const faltam = totalRodadas - rodada;
    if (faltam === 0) return 'Final';
    if (faltam === 1) return 'Semifinal';
    if (faltam === 2) return 'Quartas de final';
    if (faltam === 3) return 'Oitavas de final';
    return `Rodada ${rodada}`;
}

const ICONES_DLG = {
    lixeira: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 14H6L5 6"/><path d="M10 11v6M14 11v6"/></svg>',
    usuario: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M17 8l5 5M22 8l-5 5"/></svg>',
    aviso: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/></svg>'
};

export function confirmarAcao({ titulo, mensagem = '', confirmar = 'Confirmar', cancelar = 'Voltar', tipo = 'perigo', icone = null }) {
    return new Promise(resolve => {
        const anterior = document.activeElement;
        const nomeIcone = icone || (tipo === 'perigo' ? 'lixeira' : tipo === 'aviso' ? 'aviso' : 'info');
        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay ativo dlg-overlay';
        overlay.innerHTML = `
            <div class="dlg-confirm dlg-${tipo}" role="alertdialog" aria-modal="true" aria-labelledby="dlg-c-titulo" aria-describedby="dlg-c-msg">
                <div class="dlg-icone">${ICONES_DLG[nomeIcone] || ICONES_DLG.info}</div>
                <h3 id="dlg-c-titulo"></h3>
                <p id="dlg-c-msg"></p>
                <div class="dlg-acoes">
                    <button type="button" class="dlg-btn dlg-btn-sec" data-nao></button>
                    <button type="button" class="dlg-btn dlg-btn-pri" data-sim></button>
                </div>
            </div>`;
        overlay.querySelector('#dlg-c-titulo').textContent = titulo;
        const msg = overlay.querySelector('#dlg-c-msg');
        if (mensagem) msg.textContent = mensagem; else msg.remove();
        const btnNao = overlay.querySelector('[data-nao]');
        const btnSim = overlay.querySelector('[data-sim]');
        btnNao.textContent = cancelar;
        btnSim.textContent = confirmar;
        document.body.appendChild(overlay);

        let encerrado = false;
        const fechar = (resposta) => {
            if (encerrado) return;
            encerrado = true;
            document.removeEventListener('keydown', teclas, true);
            overlay.classList.add('saindo');
            setTimeout(() => {
                overlay.remove();
                if (anterior && typeof anterior.focus === 'function') anterior.focus();
                resolve(resposta);
            }, 160);
        };
        const teclas = (e) => {
            if (e.key === 'Escape') { e.preventDefault(); fechar(false); }
            if (e.key === 'Tab') {
                e.preventDefault();
                (document.activeElement === btnNao ? btnSim : btnNao).focus();
            }
        };
        document.addEventListener('keydown', teclas, true);
        btnNao.addEventListener('click', () => fechar(false));
        btnSim.addEventListener('click', () => fechar(true));
        overlay.addEventListener('mousedown', e => { if (e.target === overlay) fechar(false); });
        (tipo === 'perigo' ? btnNao : btnSim).focus();
    });
}

export function dialogo({ titulo, descricao = '', campos = [], confirmar = 'Confirmar', perigo = false, validar = null }) {
    return new Promise(resolve => {
        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay ativo';
        const caixa = document.createElement('div');
        caixa.className = 'modal-box modal-form';

        let html = `<button type="button" class="btn-fechar" data-cancelar>✕</button><h2></h2>`;
        if (descricao) html += `<p class="dlg-desc"></p>`;
        html += `<form class="dlg-form" novalidate>`;
        campos.forEach((c, i) => {
            const id = `dlg-${i}`;
            const req = c.required ? ' required' : '';
            const rotuloTxt = escapeHTML(c.label) + (c.required && c.tipo !== 'checkbox' ? ' *' : '');
            if (c.tipo === 'checkbox') {
                html += `<label class="dlg-check"><input type="checkbox" id="${id}"${c.valor ? ' checked' : ''}${req}> <span>${rotuloTxt}</span></label>`;
            } else {
                html += `<div class="form-group"><label for="${id}">${rotuloTxt}</label>`;
                if (c.tipo === 'textarea') {
                    html += `<textarea id="${id}" rows="${c.linhas || 3}" placeholder="${escapeHTML(c.placeholder || '')}"${req}></textarea>`;
                } else if (c.tipo === 'select') {
                    html += `<select id="${id}"${req}>${(c.opcoes || []).map(([v, t]) => `<option value="${escapeHTML(v)}">${escapeHTML(t)}</option>`).join('')}</select>`;
                } else {
                    html += `<input id="${id}" type="${c.tipo || 'text'}" placeholder="${escapeHTML(c.placeholder || '')}"${c.min !== undefined ? ` min="${c.min}"` : ''}${req}>`;
                }
                if (c.ajuda) html += `<small class="dlg-ajuda">${escapeHTML(c.ajuda)}</small>`;
                html += `</div>`;
            }
        });
        html += `<div class="dlg-erro" role="alert"></div>
                 <button type="submit" class="btn-card ${perigo ? 'btn-perigo' : ''}" style="margin-top:12px;">${escapeHTML(confirmar)}</button>
                 <button type="button" class="btn-card btn-cinza" data-cancelar style="margin-top:8px;">Cancelar</button>
                 </form>`;
        caixa.innerHTML = html;
        caixa.querySelector('h2').textContent = titulo;
        if (descricao) caixa.querySelector('.dlg-desc').textContent = descricao;
        overlay.appendChild(caixa);
        document.body.appendChild(overlay);

        campos.forEach((c, i) => {
            const el = caixa.querySelector(`#dlg-${i}`);
            if (el && c.tipo !== 'checkbox' && c.valor !== undefined && c.valor !== null) el.value = c.valor;
        });

        const fechar = (valor) => { overlay.remove(); resolve(valor); };
        caixa.querySelectorAll('[data-cancelar]').forEach(b => b.addEventListener('click', () => fechar(null)));
        overlay.addEventListener('mousedown', e => { if (e.target === overlay) fechar(null); });

        caixa.querySelector('form').addEventListener('submit', e => {
            e.preventDefault();
            const valores = {};
            let erro = '';
            campos.forEach((c, i) => {
                const el = caixa.querySelector(`#dlg-${i}`);
                const v = c.tipo === 'checkbox' ? el.checked : (el.value || '').trim();
                valores[c.id] = v;
                if (!erro && c.required && (v === '' || v === false)) erro = `Preencha: ${c.label}.`;
            });
            if (!erro && validar) erro = validar(valores) || '';
            if (erro) { caixa.querySelector('.dlg-erro').textContent = erro; return; }
            fechar(valores);
        });

        const primeiro = caixa.querySelector('input, textarea, select');
        if (primeiro) primeiro.focus();
    });
}
