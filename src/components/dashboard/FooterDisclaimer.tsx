export default function FooterDisclaimer() {
  return (
    // En móvil el padding inferior despeja la bottom tab bar fija para que el
    // texto legal quede limpio al final del scroll; en escritorio se reduce.
    <footer className="mt-8 px-4 text-center pb-[calc(6.5rem+env(safe-area-inset-bottom))] md:pb-8">
      <p className="text-xs text-zinc-500 leading-relaxed max-w-xl mx-auto">
        Los planes de entrenamiento y nutrición son generados por Inteligencia Artificial y no sustituyen el consejo médico profesional. Consulta a un médico o especialista antes de realizar cambios drásticos en tu dieta o actividad física.
      </p>
      <p className="mt-2 text-xs text-zinc-600">
        <a href="/privacidad" className="hover:text-lime-400 transition-colors underline">Privacidad</a>
        <span className="mx-2">·</span>
        <a href="/terminos" className="hover:text-lime-400 transition-colors underline">Términos</a>
      </p>
    </footer>
  );
}
