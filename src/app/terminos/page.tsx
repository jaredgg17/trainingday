import type { Metadata } from 'next';
import LegalLayout from '@/components/legal/LegalLayout';

export const metadata: Metadata = {
  title: 'Términos y Condiciones — Training Day',
  description: 'Condiciones de uso de Training Day y aviso médico.',
};

export default function TerminosPage() {
  return (
    <LegalLayout title="Términos y Condiciones" updated="20 de junio de 2026">
      <p>
        Al usar Training Day aceptas estos Términos y Condiciones. Si no estás de acuerdo, por favor
        no utilices la aplicación.
      </p>

      <div className="rounded-xl border border-amber-700/50 bg-amber-950/30 p-4">
        <h2 className="!mt-0 text-amber-300">⚠️ Aviso médico importante</h2>
        <p>
          Training Day es una herramienta informativa y motivacional. Los planes de entrenamiento y
          nutrición son generados por <strong>Inteligencia Artificial</strong> y{' '}
          <strong>NO sustituyen el consejo, diagnóstico ni tratamiento de un profesional de la
          salud</strong>. Consulta a un médico, nutriólogo o especialista antes de iniciar cualquier
          programa de ejercicio o cambio en tu alimentación, especialmente si tienes condiciones
          médicas, lesiones, estás embarazada o tomas medicamentos. Si sientes dolor, mareo o
          malestar, detente y busca atención médica.
        </p>
      </div>

      <h2>1. Descripción del servicio</h2>
      <p>
        Training Day genera planes personalizados de entrenamiento y nutrición a partir de los datos
        que proporcionas, y te permite registrar tu progreso.
      </p>

      <h2>2. Uso responsable</h2>
      <p>
        Eres responsable de usar la aplicación de forma segura y acorde a tus capacidades físicas.
        Los cálculos de calorías y cargas son estimaciones automáticas que pueden no ajustarse a tu
        situación particular.
      </p>

      <h2>3. Tu cuenta</h2>
      <p>
        Eres responsable de mantener la confidencialidad de tu contraseña y de la actividad de tu
        cuenta. Debes proporcionar información veraz para que los planes sean útiles.
      </p>

      <h2>4. Contenido generado por IA</h2>
      <p>
        El contenido generado por IA puede contener imprecisiones. Validamos la coherencia
        matemática de los planes, pero no garantizamos que sean adecuados para tu caso individual.
      </p>

      <h2>5. Limitación de responsabilidad</h2>
      <p>
        En la máxima medida permitida por la ley, Training Day no será responsable de lesiones,
        daños o pérdidas derivados del uso de la aplicación o de seguir los planes generados. Usas el
        servicio bajo tu propio riesgo.
      </p>

      <h2>6. Terminación</h2>
      <p>
        Puedes eliminar tu cuenta en cualquier momento desde <strong>Ajustes → Cuenta</strong>.
        Podemos suspender el servicio ante un uso indebido.
      </p>

      <h2>7. Cambios</h2>
      <p>
        Podemos actualizar estos términos. El uso continuado de la aplicación implica la aceptación
        de los cambios.
      </p>

      <p className="text-slate-500">
        Consulta también nuestra <a href="/privacidad">Política de Privacidad</a>.
      </p>
    </LegalLayout>
  );
}
