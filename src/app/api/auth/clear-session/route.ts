import { signOut } from '@/auth';

/**
 * Limpia una sesión inválida y vuelve a la pantalla de inicio.
 *
 * Caso de uso: la estrategia de sesión es JWT, así que una cookie puede seguir
 * siendo criptográficamente válida aunque su usuario ya no exista en la BD
 * (p. ej. cuenta borrada o BD reseteada). Eso provocaba un bucle de 500 en el
 * dashboard (FK violation al insertar `daily_logs`). `signOut` solo puede borrar
 * la cookie desde un route handler / server action — nunca durante el render de
 * un RSC — por eso el dashboard redirige aquí en vez de cerrar sesión en línea.
 */
export async function GET() {
  await signOut({ redirectTo: '/' });
}
