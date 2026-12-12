export function embaralhar(lista) {
    const a = [...lista];
    for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
}

function partidaVazia(rodada, posicao, j1 = null, j2 = null) {
    return {
        rodada, posicao,
        jogador1_id: j1, jogador2_id: j2,
        placar1: null, placar2: null, vencedor_id: null,
        status: 'pendente', wo: false, bye: false
    };
}

function marcarBye(p) {
    const vencedor = p.jogador1_id || p.jogador2_id;
    p.bye = true;
    p.status = 'finalizada';
    p.vencedor_id = vencedor;
    p.placar1 = null;
    p.placar2 = null;
}

export function totalRodadasMataMata(n) {
    let tam = 1;
    while (tam < n) tam *= 2;
    return Math.max(1, Math.log2(tam));
}

export function gerarMataMata(ids) {
    const n = ids.length;
    if (n < 2) return [];
    let tam = 1;
    while (tam < n) tam *= 2;
    const totalRodadas = Math.log2(tam);

    const sementes = embaralhar(ids);
    while (sementes.length < tam) sementes.push(null);

    const partidas = [];

    for (let i = 0; i < tam / 2; i++) {
        partidas.push(partidaVazia(1, i, sementes[i], sementes[tam - 1 - i]));
    }
    for (let r = 2; r <= totalRodadas; r++) {
        const qtd = tam / Math.pow(2, r);
        for (let i = 0; i < qtd; i++) partidas.push(partidaVazia(r, i));
    }

    partidas.filter(p => p.rodada === 1).forEach(p => {
        if (!p.jogador1_id || !p.jogador2_id) {
            marcarBye(p);
            if (totalRodadas >= 2) {
                const prox = partidas.find(q => q.rodada === 2 && q.posicao === Math.floor(p.posicao / 2));
                if (p.posicao % 2 === 0) prox.jogador1_id = p.vencedor_id; else prox.jogador2_id = p.vencedor_id;
            }
        }
    });
    return partidas;
}

export function gerarPontosCorridos(ids, idaEVolta = false) {
    if (ids.length < 2) return [];
    const lista = embaralhar(ids);
    if (lista.length % 2 === 1) lista.push(null);
    const n = lista.length;
    const rodadas = n - 1;
    const partidas = [];

    for (let r = 0; r < rodadas; r++) {
        let pos = 0;
        for (let i = 0; i < n / 2; i++) {
            const a = lista[i];
            const b = lista[n - 1 - i];
            if (!a || !b) continue;
            const inverter = r % 2 === 1 && i === 0;
            partidas.push(partidaVazia(r + 1, pos++, inverter ? b : a, inverter ? a : b));
        }
        lista.splice(1, 0, lista.pop());
    }

    if (idaEVolta) {
        const turno = [...partidas];
        turno.forEach(p => partidas.push(partidaVazia(p.rodada + rodadas, p.posicao, p.jogador2_id, p.jogador1_id)));
    }
    return partidas;
}

export function totalRodadasSuico(n) {
    return Math.max(1, Math.ceil(Math.log2(Math.max(2, n))));
}

export function parearSuico(jogadoresOrdenados, jaJogaram, jaTiveramBye, rodada) {
    const lista = [...jogadoresOrdenados];
    const partidas = [];
    let pos = 0;

    if (lista.length % 2 === 1) {
        let idx = -1;
        for (let i = lista.length - 1; i >= 0; i--) {
            if (!jaTiveramBye.has(lista[i])) { idx = i; break; }
        }
        if (idx === -1) idx = lista.length - 1;
        const [folga] = lista.splice(idx, 1);
        const p = partidaVazia(rodada, pos++, folga, null);
        marcarBye(p);
        partidas.push(p);
    }

    const usados = new Set();
    for (let i = 0; i < lista.length; i++) {
        const a = lista[i];
        if (usados.has(a)) continue;
        usados.add(a);
        let oponente = null;
        for (let j = i + 1; j < lista.length; j++) {
            const b = lista[j];
            if (usados.has(b)) continue;
            if (!jaJogaram.has(chavePar(a, b))) { oponente = b; break; }
        }
        if (!oponente) {
            for (let j = i + 1; j < lista.length; j++) { if (!usados.has(lista[j])) { oponente = lista[j]; break; } }
        }
        if (oponente) {
            usados.add(oponente);
            partidas.push(partidaVazia(rodada, pos++, a, oponente));
        }
    }
    return partidas;
}

export function chavePar(a, b) {
    return [a, b].sort().join('|');
}

export function gerarSuicoRodada1(ids) {
    return parearSuico(embaralhar(ids), new Set(), new Set(), 1);
}

export function gerarProximaRodadaSuico(ids, partidas) {
    const ultima = Math.max(0, ...partidas.map(p => p.rodada));
    const tabela = calcularClassificacao(ids, partidas);
    const ordenados = tabela.map(l => l.id).filter(id => ids.includes(id));
    const jaJogaram = new Set();
    const jaTiveramBye = new Set();
    partidas.forEach(p => {
        if (p.bye) jaTiveramBye.add(p.vencedor_id);
        else if (p.jogador1_id && p.jogador2_id) jaJogaram.add(chavePar(p.jogador1_id, p.jogador2_id));
    });
    return parearSuico(ordenados, jaJogaram, jaTiveramBye, ultima + 1);
}

export function calcularClassificacao(idsInscritos, partidas) {
    const mapa = {};
    const garantir = (id) => {
        if (!id) return null;
        if (!mapa[id]) mapa[id] = { id, pontos: 0, jogos: 0, vitorias: 0, empates: 0, derrotas: 0, gp: 0, gc: 0, sg: 0 };
        return mapa[id];
    };
    idsInscritos.forEach(garantir);

    partidas.filter(p => p.status === 'finalizada').forEach(p => {
        if (p.bye) {
            const l = garantir(p.vencedor_id);
            l.jogos++; l.vitorias++; l.pontos += 3;
            return;
        }
        const a = garantir(p.jogador1_id);
        const b = garantir(p.jogador2_id);
        if (!a || !b) return;
        a.jogos++; b.jogos++;
        const p1 = p.placar1 ?? 0;
        const p2 = p.placar2 ?? 0;
        if (!p.wo) { a.gp += p1; a.gc += p2; b.gp += p2; b.gc += p1; }
        if (p.vencedor_id === a.id) { a.vitorias++; a.pontos += 3; b.derrotas++; }
        else if (p.vencedor_id === b.id) { b.vitorias++; b.pontos += 3; a.derrotas++; }
        else { a.empates++; b.empates++; a.pontos++; b.pontos++; }
    });

    const linhas = Object.values(mapa);
    linhas.forEach(l => { l.sg = l.gp - l.gc; });
    linhas.sort((x, y) => y.pontos - x.pontos || y.vitorias - x.vitorias || y.sg - x.sg || y.gp - x.gp);
    return linhas;
}

export function descobrirCampeao(formato, ids, partidas) {
    if (!partidas.length) return null;
    if (formato === 'mata_mata') {
        const ultima = Math.max(...partidas.map(p => p.rodada));
        const final = partidas.find(p => p.rodada === ultima);
        return final && final.status === 'finalizada' ? final.vencedor_id : null;
    }
    const tabela = calcularClassificacao(ids, partidas);
    return tabela.length ? tabela[0].id : null;
}

export function gerarPartidas(formato, ids) {
    switch (formato) {
        case 'pontos_corridos': return gerarPontosCorridos(ids, false);
        case 'pontos_corridos_ida_volta': return gerarPontosCorridos(ids, true);
        case 'suico': return gerarSuicoRodada1(ids);
        case 'mata_mata':
        default: return gerarMataMata(ids);
    }
}
