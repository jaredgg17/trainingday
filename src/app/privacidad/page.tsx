import type { Metadata } from 'next';
import LegalLayout from '@/components/legal/LegalLayout';

export const metadata: Metadata = {
  title: 'Política de Privacidad — Training Day',
  description: 'Cómo Training Day recopila, usa y protege tus datos.',
};

export default function PrivacidadPage() {
  return (
    <LegalLayout title="Política de Privacidad" updated="20 de junio de 2026">
      <p>
        En Training Day nos tomamos en serio tu privacidad. Esta política explica qué datos
        recopilamos, para qué los usamos y qué control tienes sobre ellos.
      </p>

      <h2>1. Datos que recopilamos</h2>
      <ul>
        <li>
          <strong>Cuenta:</strong> tu correo electrónico y una contraseña cifrada (hash), o tu
          identificador de Google si inicias sesión con OAuth.
        </li>
        <li>
          <strong>Perfil físico:</strong> edad, género, estatura, peso, nivel de actividad,
          objetivo, preferencias alimentarias y restricciones médicas que tú nos proporcionas.
        </li>
        <li>
          <strong>Actividad:</strong> tus planes generados, registros diarios (entrenamiento,
          comidas, hidratación) e historial de peso.
        </li>
      </ul>

      <h2>2. Para qué usamos tus datos</h2>
      <p>
        Usamos tus datos exclusivamente para generar y ajustar tu plan personalizado de
        entrenamiento y nutrición, mostrar tu progreso y mantener tu cuenta. No vendemos tus datos
        ni los usamos con fines publicitarios.
      </p>

      <h2>3. Procesamiento con Inteligencia Artificial</h2>
      <p>
        Para generar los planes enviamos los datos relevantes de tu perfil a nuestro proveedor de
        IA (Groq) que ejecuta el modelo de lenguaje. Limitamos y saneamos la información que se
        envía. Los planes resultantes se guardan en tu cuenta.
      </p>

      <h2>4. Dónde se almacenan</h2>
      <p>
        Tus datos se almacenan en una base de datos PostgreSQL. Las contraseñas se guardan con hash
        (bcrypt); nunca en texto plano.
      </p>

      <h2>5. Tus derechos</h2>
      <ul>
        <li>
          <strong>Acceso y exportación:</strong> puedes descargar todos tus datos en formato JSON
          desde la sección <strong>Ajustes → Cuenta</strong>.
        </li>
        <li>
          <strong>Eliminación:</strong> puedes borrar tu cuenta y todos sus datos asociados de
          forma permanente desde la misma sección.
        </li>
        <li>
          <strong>Rectificación:</strong> puedes actualizar tu perfil físico en cualquier momento.
        </li>
      </ul>

      <h2>6. Seguridad</h2>
      <p>
        Aplicamos medidas como cifrado de contraseñas, validación y límites de entrada, protección
        de rutas y cabeceras de seguridad. Ningún sistema es 100% infalible, pero trabajamos para
        proteger tu información.
      </p>

      <h2>7. Menores de edad</h2>
      <p>
        Training Day no está dirigido a menores de edad. No recopilamos conscientemente datos de
        personas menores de edad.
      </p>

      <h2>8. Cambios</h2>
      <p>
        Podemos actualizar esta política. Publicaremos los cambios en esta página con su fecha de
        actualización.
      </p>

      <p className="text-slate-500">
        Consulta también nuestros <a href="/terminos">Términos y Condiciones</a>.
      </p>
    </LegalLayout>
  );
}
