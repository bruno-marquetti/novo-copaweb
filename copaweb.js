import { supabase } from './supabase.js?v=9';
import {
    PLATAFORMAS, TIPOS, STATUS, FORMATOS,
    rotulo, rotuloJogo, escapeHTML, opcoesJogoHTML, opcoesSimplesHTML, preencherFiltro,
    formatarDataHora, confirmarAcao
} from './catalogo.js?v=9';

let campeonatosData = [];
let contagemInscritos = {};
let filtros = { jogo: 'todos', plataforma: 'todas', status: 'todos', tipo: 'todos', formato: 'todos', busca: '' };
const POR_PAGINA = 12;
let mostrando = 0;

const NA_RAIZ = !window.location.pathname.includes('/paginas/');
const PREFIXO_PAGINAS = NA_RAIZ ? './paginas/' : './';

export function mostrarToast(mensagem, tipo = 'sucesso') {
    let container = document.querySelector('.toast-container');
    if (!container) {
        container = document.createElement('div');
        container.className = 'toast-container';
        document.body.appendChild(container);
    }
    const toast = document.createElement('div');
    toast.className = `toast ${tipo}`;
    toast.setAttribute('role', tipo === 'erro' ? 'alert' : 'status');
    toast.innerHTML = `<span class="toast-icone">${tipo === 'erro' ? '!' : '✓'}</span><span class="toast-msg">${escapeHTML(mensagem)}</span><button class="fechar-toast" aria-label="Fechar">✕</button><i class="toast-barra"></i>`;
    container.appendChild(toast);
    setTimeout(() => toast.classList.add('show'), 10);
    toast.querySelector('.fechar-toast').onclick = () => {
        toast.classList.remove('show');
        setTimeout(() => toast.remove(), 400);
    };
    setTimeout(() => {
        if (toast.parentElement) {
            toast.classList.remove('show');
            setTimeout(() => toast.remove(), 400);
        }
    }, 4500);
}

function traduzirErroAuth(error) {
    const msg = (error && error.message) || '';
    if (/invalid login credentials/i.test(msg)) return 'E-mail ou senha incorretos.';
    if (/email not confirmed/i.test(msg)) return 'Confirme seu e-mail antes de entrar (veja a caixa de entrada e o spam).';
    if (/already registered|already been registered/i.test(msg)) return 'Este e-mail já está cadastrado. Faça login.';
    if (/password should be at least|weak password/i.test(msg)) return 'A senha é fraca ou curta demais (use pelo menos 6 caracteres).';
    if (/rate limit|too many/i.test(msg)) return 'Muitas tentativas. Aguarde um pouco e tente de novo.';
    return 'Não foi possível concluir: ' + msg;
}

async function obterSessao() {
    const { data: { session } } = await supabase.auth.getSession();
    return session;
}

async function carregarDadosIniciais() {
    const { data, error } = await supabase.from('campeonatos').select('*').order('id', { ascending: false });
    if (error) {
        console.error('Erro ao buscar campeonatos:', error);
        mostrarToast('Não foi possível carregar os campeonatos.', 'erro');
        return;
    }
    campeonatosData = data || [];

    contagemInscritos = {};
    const { data: insc } = await supabase.from('inscricoes').select('campeonato_id');
    (insc || []).forEach(i => {
        const k = Number(i.campeonato_id);
        contagemInscritos[k] = (contagemInscritos[k] || 0) + 1;
    });

    await renderizarCampeonatos();
}

async function obterInscricoesUsuario() {
    const session = await obterSessao();
    if (!session) return [];
    const { data, error } = await supabase
        .from('inscricoes')
        .select('campeonato_id')
        .eq('usuario_id', session.user.id);
    if (error || !data) return [];
    return data.map(i => Number(i.campeonato_id));
}

async function renderizarCampeonatos() {
    const container = document.querySelector('.container-principal .grid-3-colunas');
    if (!container) return;

    const inscricoesIds = await obterInscricoesUsuario();
    const busca = (filtros.busca || '').toLowerCase();

    const filtrados = campeonatosData.filter(camp => {
        const matchJogo = filtros.jogo === 'todos' || camp.jogo === filtros.jogo;
        const matchPlataforma = filtros.plataforma === 'todas' || camp.plataforma === filtros.plataforma;
        const matchStatus = filtros.status === 'todos' || camp.status === filtros.status;
        const matchTipo = filtros.tipo === 'todos' || camp.tipo === filtros.tipo;
        const matchFormato = filtros.formato === 'todos' || camp.formato === filtros.formato;
        const matchBusca = (camp.nome || '').toLowerCase().includes(busca);
        return matchJogo && matchPlataforma && matchStatus && matchTipo && matchFormato && matchBusca;
    });

    const porPagina = Number(container.dataset.limite) || POR_PAGINA;
    if (!mostrando) mostrando = porPagina;
    const btnMais = document.getElementById('btn-mais');
    if (btnMais) btnMais.style.display = filtrados.length > mostrando ? 'block' : 'none';

    container.innerHTML = '';

    const contador = document.getElementById('contador-resultados');
    if (contador) contador.textContent = `${filtrados.length} campeonato${filtrados.length === 1 ? '' : 's'}`;

    if (filtrados.length === 0) {
        container.innerHTML = '<p style="text-align:center; padding: 40px; color: #6B6B76; grid-column: 1 / -1;">Nenhum campeonato encontrado.</p>';
        return;
    }

    const fragmento = document.createDocumentFragment();

    filtrados.slice(0, mostrando).forEach(camp => {
        let textoBotao = 'Ver Detalhes';
        if (camp.status === 'andamento') textoBotao = 'Ver Chaves';
        if (camp.status === 'finalizado') textoBotao = 'Ver Ranking';

        const statusTexto = rotulo(STATUS, camp.status);
        const inscritos = contagemInscritos[Number(camp.id)] || 0;
        const jaInscrito = inscricoesIds.includes(Number(camp.id));

        const card = document.createElement('div');
        card.className = 'card-quadrado';
        card.innerHTML = `
            <div>
                <div class="tags-card"></div>
                <h3></h3>
                <p class="linha-vagas"></p>
                ${camp.pausado ? '<p class="selo-pausa">⏸ Campeonato pausado pelo organizador</p>' : ''}
                ${jaInscrito ? '<p style="color: var(--crimson-red); font-weight: bold; font-size: 0.8rem; margin-top: 5px;">✓ Inscrito</p>' : ''}
            </div>
            <a class="btn-card"></a>
        `;
        const tags = [rotuloJogo(camp.jogo), rotulo(FORMATOS, camp.formato), rotulo(TIPOS, camp.tipo)].filter(Boolean);
        card.querySelector('.tags-card').innerHTML = tags.map(t => `<span class="tag">${escapeHTML(t)}</span>`).join('');
        card.querySelector('h3').textContent = camp.nome || 'Sem nome';
        card.querySelector('.linha-vagas').textContent = `Vagas: ${inscritos}/${camp.vagas ?? '-'} • ${statusTexto}`;
        const btn = card.querySelector('.btn-card');
        btn.textContent = textoBotao;
        btn.href = `${PREFIXO_PAGINAS}torneio.html?id=${encodeURIComponent(camp.id)}`;

        fragmento.appendChild(card);
    });

    container.appendChild(fragmento);
}

function ligarFiltros() {

    preencherFiltro(document.getElementById('filtro-jogo'), 'Todas as modalidades', 'todos', opcoesJogoHTML());
    preencherFiltro(document.getElementById('filtro-plataforma'), 'Todas as plataformas', 'todas', opcoesSimplesHTML(PLATAFORMAS));
    preencherFiltro(document.getElementById('filtro-status'), 'Todos os status', 'todos', opcoesSimplesHTML(STATUS));
    preencherFiltro(document.getElementById('filtro-tipo'), 'Online e presencial', 'todos', opcoesSimplesHTML(TIPOS));
    preencherFiltro(document.getElementById('filtro-formato'), 'Todos os formatos', 'todos', opcoesSimplesHTML(FORMATOS));

    const mapa = {
        'filtro-jogo': 'jogo',
        'filtro-plataforma': 'plataforma',
        'filtro-status': 'status',
        'filtro-tipo': 'tipo',
        'filtro-formato': 'formato'
    };
    Object.entries(mapa).forEach(([idElemento, chave]) => {
        const el = document.getElementById(idElemento);
        if (el) {
            el.addEventListener('change', (e) => {
                filtros[chave] = e.target.value;
                mostrando = 0;
                renderizarCampeonatos();
            });
        }
    });

    const limpar = document.getElementById('btn-limpar-filtros');
    if (limpar) {
        limpar.addEventListener('click', () => {
            filtros = { jogo: 'todos', plataforma: 'todas', status: 'todos', tipo: 'todos', formato: 'todos', busca: '' };
            Object.keys(mapa).forEach(idEl => { const el = document.getElementById(idEl); if (el) el.selectedIndex = 0; });
            const b = document.getElementById('busca'); if (b) b.value = '';
            mostrando = 0;
            renderizarCampeonatos();
        });
    }
}

async function atualizarBadgeNotificacoes(session) {
    const link = document.querySelector('nav a[href$="areausuario.html"]');
    if (!link || !session) return;
    const { count } = await supabase
        .from('notificacoes')
        .select('id', { count: 'exact', head: true })
        .eq('usuario_id', session.user.id)
        .eq('lida', false);
    const antigo = link.querySelector('.badge-nav');
    if (antigo) antigo.remove();
    if (count && count > 0) {
        const b = document.createElement('span');
        b.className = 'badge-nav';
        b.textContent = count > 99 ? '99+' : String(count);
        link.appendChild(b);
    }
}

async function renderizarNotificacoes(session) {
    const lista = document.getElementById('lista-notificacoes');
    if (!lista) return;

    const { data, error } = await supabase
        .from('notificacoes')
        .select('*')
        .eq('usuario_id', session.user.id)
        .order('created_at', { ascending: false })
        .limit(30);

    const naoLidas = (data || []).filter(n => !n.lida).length;
    const contador = document.getElementById('user-notif-count');
    if (contador) contador.textContent = naoLidas > 0 ? `${naoLidas} nova${naoLidas > 1 ? 's' : ''}` : 'Tudo lido';

    const btnTodas = document.getElementById('btn-marcar-todas');
    if (btnTodas) {
        btnTodas.style.display = naoLidas > 0 ? '' : 'none';
        btnTodas.onclick = async () => {
            await supabase.from('notificacoes').update({ lida: true }).eq('usuario_id', session.user.id).eq('lida', false);
            await renderizarNotificacoes(session);
            atualizarBadgeNotificacoes(session);
        };
    }

    if (error || !data || data.length === 0) {
        lista.innerHTML = '<p style="color: var(--text-secondary);">Nenhum aviso por enquanto. Quando um organizador pausar, alterar ou mudar algo no seu campeonato, você será avisado aqui.</p>';
        return;
    }

    lista.innerHTML = '';
    data.forEach(n => {
        const item = document.createElement('div');
        item.className = 'notificacao' + (n.lida ? '' : ' nao-lida');
        item.innerHTML = `
            <div class="notif-topo"><strong></strong><small></small></div>
            <p class="notif-msg"></p>
            <div class="notif-acoes"></div>`;
        item.querySelector('strong').textContent = n.titulo;
        item.querySelector('small').textContent = formatarDataHora(n.created_at);
        item.querySelector('.notif-msg').textContent = n.mensagem || '';
        const acoes = item.querySelector('.notif-acoes');
        if (n.campeonato_id) {
            const a = document.createElement('a');
            a.href = `torneio.html?id=${encodeURIComponent(n.campeonato_id)}`;
            a.textContent = 'Abrir campeonato';
            acoes.appendChild(a);
        }
        if (!n.lida) {
            const b = document.createElement('button');
            b.type = 'button';
            b.textContent = 'Marcar como lida';
            b.addEventListener('click', async () => {
                await supabase.from('notificacoes').update({ lida: true }).eq('id', n.id);
                await renderizarNotificacoes(session);
                atualizarBadgeNotificacoes(session);
            });
            acoes.appendChild(b);
        }
        lista.appendChild(item);
    });
}

function redimensionarImagem(arquivo, tamanho = 256) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        const url = URL.createObjectURL(arquivo);
        img.onload = () => {
            const lado = Math.min(img.width, img.height);
            const sx = (img.width - lado) / 2;
            const sy = (img.height - lado) / 2;
            const canvas = document.createElement('canvas');
            canvas.width = tamanho; canvas.height = tamanho;
            canvas.getContext('2d').drawImage(img, sx, sy, lado, lado, 0, 0, tamanho, tamanho);
            URL.revokeObjectURL(url);
            canvas.toBlob(b => b ? resolve(b) : reject(new Error('Falha ao processar a imagem')), 'image/jpeg', 0.88);
        };
        img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('Arquivo de imagem inválido')); };
        img.src = url;
    });
}

async function enviarFotoPerfil(arquivo, userId) {
    const blob = await redimensionarImagem(arquivo);
    const caminho = `${userId}/avatar.jpg`;
    const { error } = await supabase.storage.from('avatars').upload(caminho, blob, { upsert: true, contentType: 'image/jpeg' });
    if (error) throw error;
    const { data } = supabase.storage.from('avatars').getPublicUrl(caminho);
    return `${data.publicUrl}?v=${Date.now()}`;
}

function pintarAvatar(el, perfil, tamanhoFonte = '2rem') {
    el.innerHTML = '';
    el.style.cssText = 'display:flex; align-items:center; justify-content:center; font-size:' + tamanhoFonte + '; color:var(--void-black); font-weight:bold; overflow:hidden;';
    if (perfil.avatar_url) {
        const img = document.createElement('img');
        img.src = perfil.avatar_url;
        img.alt = perfil.nome || '';
        img.style.cssText = 'width:100%; height:100%; object-fit:cover;';
        el.appendChild(img);
    } else {
        el.textContent = (perfil.nome || 'J').split(' ').filter(Boolean).map(n => n[0]).join('').substring(0, 2).toUpperCase();
    }
}

async function carregarMeuPerfil(session) {
    const { data } = await supabase.from('profiles').select('id, nome, avatar_url').eq('id', session.user.id).maybeSingle();
    return {
        id: session.user.id,
        nome: data?.nome || session.user.user_metadata?.nome || 'Jogador',
        avatar_url: data?.avatar_url || null
    };
}

document.addEventListener('DOMContentLoaded', async () => {

    if (document.querySelector('.grid-3-colunas')) {
        const btnMais = document.getElementById('btn-mais');
        if (btnMais) btnMais.addEventListener('click', () => { mostrando += POR_PAGINA; renderizarCampeonatos(); });
        ligarFiltros();
        await carregarDadosIniciais();
        const inputBusca = document.getElementById('busca');
        if (inputBusca) {
            inputBusca.addEventListener('input', (e) => {
                filtros.busca = e.target.value;
                mostrando = 0;
                renderizarCampeonatos();
            });
        }
    }

    const sessaoNav = await obterSessao();
    const btnNavLogin = document.getElementById('btn-nav-login');
    if (btnNavLogin && sessaoNav) {
        btnNavLogin.innerText = 'Sair';
        btnNavLogin.href = '#';
        btnNavLogin.style.backgroundColor = 'var(--crimson-red)';
        btnNavLogin.style.color = 'white';
        btnNavLogin.addEventListener('click', async (e) => {
            e.preventDefault();
            await supabase.auth.signOut();
            window.location.reload();
        });
    }
    if (sessaoNav) atualizarBadgeNotificacoes(sessaoNav);

    const formCadastro = document.getElementById('form-cadastro');
    if (formCadastro) {
        formCadastro.addEventListener('submit', async function (e) {
            e.preventDefault();
            const botao = formCadastro.querySelector('button[type="submit"]');
            if (botao.disabled) return;
            botao.disabled = true;
            const nome = document.getElementById('cad-nome').value.trim();
            const email = document.getElementById('cad-email').value.trim();
            const senha = document.getElementById('cad-senha').value;

            const { data, error } = await supabase.auth.signUp({
                email,
                password: senha,
                options: { data: { nome } }
            });
            if (error) { botao.disabled = false; mostrarToast(traduzirErroAuth(error), 'erro'); return; }

            if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
                botao.disabled = false;
                mostrarToast('Este e-mail já está cadastrado. Faça login.', 'erro');
                return;
            }

            let sessao = data.session;
            if (!sessao) {
                const { data: dadosLogin, error: erroLogin } = await supabase.auth.signInWithPassword({ email, password: senha });
                if (!erroLogin) sessao = dadosLogin.session;
            }

            if (sessao) {
                mostrarToast('Conta criada! Entrando...', 'sucesso');
                setTimeout(() => window.location.href = './campeonatos.html', 1200);
            } else {
                mostrarToast('Conta criada! Confirme seu e-mail antes de entrar.', 'sucesso');
                setTimeout(() => window.location.href = './login.html', 2500);
            }
        });
    }

    const formLogin = document.getElementById('form-login');
    if (formLogin) {
        formLogin.addEventListener('submit', async function (e) {
            e.preventDefault();
            const botao = formLogin.querySelector('button[type="submit"]');
            if (botao.disabled) return;
            botao.disabled = true;
            const email = document.getElementById('login-email').value.trim();
            const senha = document.getElementById('login-senha').value;

            const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
            if (error) { botao.disabled = false; mostrarToast(traduzirErroAuth(error), 'erro'); return; }

            const volta = new URLSearchParams(window.location.search).get('volta');

            if (volta && /^[\w\-./?=&%#]+$/.test(volta) && !volta.startsWith('//') && !/^[a-z]+:/i.test(volta)) {
                window.location.href = volta;
            } else {
                window.location.href = './areausuario.html';
            }
        });
    }

    const userNome = document.getElementById('user-nome');
    if (userNome) {
        const session = await obterSessao();
        if (!session) { window.location.href = './login.html'; return; }

        const perfil = await carregarMeuPerfil(session);
        userNome.innerText = perfil.nome;
        document.getElementById('user-email').innerText = session.user.email;
        pintarAvatar(document.getElementById('user-avatar'), perfil);

        const { data: inscricoes } = await supabase
            .from('inscricoes')
            .select('campeonato_id, campeonatos(*)')
            .eq('usuario_id', session.user.id);

        const containerInscricoes = document.getElementById('lista-inscricoes');
        if (containerInscricoes) {
            const validas = (inscricoes || []).filter(i => i.campeonatos);

            if (validas.length === 0) {
                containerInscricoes.innerHTML = '<p style="color: var(--text-secondary);">Você ainda não se inscreveu em nenhum campeonato.</p>';
            } else {
                containerInscricoes.innerHTML = '';
                validas.forEach(item => {
                    const camp = item.campeonatos;
                    const bloco = document.createElement('div');
                    bloco.className = 'linha-camp';
                    bloco.innerHTML = `
                        <div>
                            <h4></h4>
                            <p class="linha-camp-info"></p>
                        </div>
                        <div class="linha-camp-acoes"></div>
                    `;
                    bloco.querySelector('h4').textContent = camp.nome || 'Sem nome';
                    bloco.querySelector('.linha-camp-info').textContent =
                        `${rotuloJogo(camp.jogo) || (camp.plataforma || '').toUpperCase()} • ${rotulo(STATUS, camp.status)}${camp.pausado ? ' • ⏸ Pausado' : ''}`;
                    const acoes = bloco.querySelector('.linha-camp-acoes');

                    const ver = document.createElement('a');
                    ver.href = `torneio.html?id=${encodeURIComponent(camp.id)}`;
                    ver.className = 'btn-mini';
                    ver.textContent = 'Abrir';
                    acoes.appendChild(ver);

                    if (camp.status === 'inscricao') {
                        const cancelar = document.createElement('button');
                        cancelar.type = 'button';
                        cancelar.className = 'btn-mini btn-mini-perigo';
                        cancelar.textContent = 'Cancelar';
                        cancelar.addEventListener('click', () => window.cancelarInscricaoArea(camp.id));
                        acoes.appendChild(cancelar);
                    }
                    containerInscricoes.appendChild(bloco);
                });
            }
            document.getElementById('user-inscricoes-count').innerText = validas.length + ' Campeonatos';
        }

        const listaCriados = document.getElementById('lista-criados');
        if (listaCriados) {
            const { data: criados } = await supabase
                .from('campeonatos').select('*').eq('criador_id', session.user.id).order('id', { ascending: false });
            document.getElementById('user-criados-count').innerText = (criados || []).length + ' Campeonatos';
            if (!criados || criados.length === 0) {
                listaCriados.innerHTML = '<p style="color: var(--text-secondary);">Você ainda não criou nenhum campeonato.</p>';
            } else {
                listaCriados.innerHTML = '';
                criados.forEach(camp => {
                    const bloco = document.createElement('div');
                    bloco.className = 'linha-camp';
                    bloco.innerHTML = `<div><h4></h4><p class="linha-camp-info"></p></div><div class="linha-camp-acoes"></div>`;
                    bloco.querySelector('h4').textContent = camp.nome || 'Sem nome';
                    bloco.querySelector('.linha-camp-info').textContent =
                        `${rotuloJogo(camp.jogo)} • ${rotulo(STATUS, camp.status)}${camp.pausado ? ' • ⏸ Pausado' : ''}`;
                    const a = document.createElement('a');
                    a.href = `torneio.html?id=${encodeURIComponent(camp.id)}#organizador`;
                    a.className = 'btn-mini';
                    a.textContent = 'Gerenciar';
                    bloco.querySelector('.linha-camp-acoes').appendChild(a);
                    listaCriados.appendChild(bloco);
                });
            }
        }

        await renderizarNotificacoes(session);

        const elJogos = document.getElementById('stat-jogos');
        const elVit = document.getElementById('stat-vitorias');
        if (elJogos || elVit) {
            const uid = session.user.id;
            const { data: partidas } = await supabase
                .from('partidas')
                .select('jogador1_id, jogador2_id, vencedor_id, status, bye')
                .or(`jogador1_id.eq.${uid},jogador2_id.eq.${uid}`)
                .eq('status', 'finalizada');
            const jogadas = (partidas || []).filter(p => !p.bye);
            const vitorias = jogadas.filter(p => p.vencedor_id === uid).length;
            const derrotas = jogadas.filter(p => p.vencedor_id && p.vencedor_id !== uid).length;
            if (elJogos) elJogos.textContent = `${jogadas.length} Jogos`;
            if (elVit) elVit.textContent = `${vitorias} Vitórias • ${derrotas} Derrotas`;
        }
    }

    window.cancelarInscricaoArea = async function (idCamp) {
        const session = await obterSessao();
        if (!session) return;
        const ok = await confirmarAcao({
            titulo: 'Cancelar inscrição?',
            mensagem: 'Você vai perder sua vaga neste campeonato. Se as inscrições ainda estiverem abertas, poderá se inscrever de novo.',
            confirmar: 'Cancelar inscrição',
            cancelar: 'Manter inscrição',
            tipo: 'perigo',
            icone: 'usuario'
        });
        if (!ok) return;
        const { error } = await supabase
            .from('inscricoes').delete()
            .eq('usuario_id', session.user.id).eq('campeonato_id', Number(idCamp));
        if (error) { mostrarToast('Erro ao cancelar: ' + error.message, 'erro'); return; }
        mostrarToast('Inscrição cancelada.', 'sucesso');
        setTimeout(() => window.location.reload(), 800);
    };

    const btnSair = document.getElementById('btn-sair');
    if (btnSair) {
        btnSair.addEventListener('click', async function (e) {
            e.preventDefault();
            await supabase.auth.signOut();
            window.location.href = NA_RAIZ ? './index.html' : '../index.html';
        });
    }

    const formConfig = document.getElementById('form-config');
    if (formConfig) {
        const session = await obterSessao();
        if (!session) { window.location.href = './login.html'; return; }

        const perfil = await carregarMeuPerfil(session);
        document.getElementById('config-nome').value = perfil.nome;
        document.getElementById('config-email').value = session.user.email;

        const preview = document.getElementById('config-avatar-preview');
        const inputFoto = document.getElementById('config-foto');
        const btnRemover = document.getElementById('btn-remover-foto');
        let fotoNova = null;
        let removerFoto = false;

        if (preview) pintarAvatar(preview, perfil, '1.6rem');

        if (inputFoto) {
            inputFoto.addEventListener('change', () => {
                const arq = inputFoto.files[0];
                if (!arq) return;
                if (!/^image\/(jpeg|png|webp|gif)$/.test(arq.type)) { mostrarToast('Use uma imagem JPG, PNG, WEBP ou GIF.', 'erro'); inputFoto.value = ''; return; }
                if (arq.size > 8 * 1024 * 1024) { mostrarToast('A imagem deve ter no máximo 8 MB.', 'erro'); inputFoto.value = ''; return; }
                fotoNova = arq;
                removerFoto = false;
                pintarAvatar(preview, { nome: perfil.nome, avatar_url: URL.createObjectURL(arq) }, '1.6rem');
            });
        }
        if (btnRemover) {
            btnRemover.addEventListener('click', () => {
                fotoNova = null;
                removerFoto = true;
                if (inputFoto) inputFoto.value = '';
                pintarAvatar(preview, { nome: perfil.nome, avatar_url: null }, '1.6rem');
            });
        }

        formConfig.addEventListener('submit', async function (e) {
            e.preventDefault();
            const novoNome = document.getElementById('config-nome').value.trim();
            const novaSenha = document.getElementById('config-senha').value;
            if (!novoNome) { mostrarToast('Informe um nome de jogador.', 'erro'); return; }

            let avatarUrl = perfil.avatar_url;
            try {
                if (fotoNova) avatarUrl = await enviarFotoPerfil(fotoNova, session.user.id);
                if (removerFoto) {
                    await supabase.storage.from('avatars').remove([`${session.user.id}/avatar.jpg`]);
                    avatarUrl = null;
                }
            } catch (err) {
                mostrarToast('Erro ao enviar a foto: ' + (err.message || err), 'erro');
                return;
            }

            const { error: erroNome } = await supabase.auth.updateUser({ data: { nome: novoNome } });
            const { error: erroPerfil } = await supabase
                .from('profiles').upsert({ id: session.user.id, nome: novoNome, avatar_url: avatarUrl });

            if (novaSenha.trim() !== '') {
                const { error: erroSenha } = await supabase.auth.updateUser({ password: novaSenha });
                if (erroSenha) { mostrarToast('Erro na senha: ' + erroSenha.message, 'erro'); return; }
            }

            if (erroNome || erroPerfil) { mostrarToast('Erro ao salvar: ' + (erroNome || erroPerfil).message, 'erro'); return; }

            mostrarToast('Configurações salvas!', 'sucesso');
            setTimeout(() => window.location.reload(), 1200);
        });
    }
});
