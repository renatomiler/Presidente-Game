// Servidor do Jurídico Fácil: API + app (PWA) no mesmo endereço.
import { abrirBanco } from './db.js';
import { criarApp } from './app.js';
import { enviarLembretes } from './email.js';

const db = abrirBanco(process.env.DB_PATH || new URL('../data/juridico.db', import.meta.url).pathname);
const app = criarApp(db);
const porta = Number(process.env.PORT || 8080);

app.listen(porta, () => console.log(`Jurídico Fácil em http://localhost:${porta}`));

// Lembretes por e-mail: verifica a cada hora.
const rodarLembretes = () => enviarLembretes(db).catch((e) => console.error('lembretes:', e.message));
setTimeout(rodarLembretes, 15000);
setInterval(rodarLembretes, 3600000);
