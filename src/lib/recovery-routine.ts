import type { WorkoutDay } from '@/types/dashboard';

/**
 * Rutina fija de recuperación activa (movilidad + estiramiento). No la genera la
 * IA: es igual para todos en v1. Se pasa como `WorkoutDay` sintético a
 * `WorkoutFocusMode` para reutilizar el timer circular tal cual.
 */
export const RECOVERY_ROUTINE: WorkoutDay = {
  name: 'Recuperación Activa',
  focus: 'Movilidad y estiramiento',
  duration_minutes: 8,
  exercises: [
    {
      name: 'Estiramiento de isquiotibiales',
      sets: 1,
      reps: '30s por lado',
      rest_seconds: 10,
      notes: 'Siéntate con las piernas extendidas e inclínate hacia adelante desde la cadera, sin doblar la espalda. Toca el nombre del ejercicio para ver cómo se hace.',
    },
    {
      name: 'Estiramiento de cuádriceps',
      sets: 1,
      reps: '30s por lado',
      rest_seconds: 10,
      notes: 'De pie, sujeta tu tobillo y lleva el talón hacia el glúteo manteniendo las rodillas juntas. Toca el nombre del ejercicio para ver cómo se hace.',
    },
    {
      name: 'Movilidad de cadera (90/90)',
      sets: 1,
      reps: '45s por lado',
      rest_seconds: 10,
      notes: 'Siéntate con ambas piernas dobladas a 90°, una hacia adelante y otra hacia atrás, y rota de un lado a otro. Toca el nombre del ejercicio para ver cómo se hace.',
    },
    {
      name: 'Estiramiento de pecho y hombros',
      sets: 1,
      reps: '30s por lado',
      rest_seconds: 10,
      notes: 'Entrelaza las manos detrás de la espalda y abre el pecho, elevando ligeramente los brazos. Toca el nombre del ejercicio para ver cómo se hace.',
    },
    {
      name: 'Respiración diafragmática',
      sets: 1,
      reps: '60s',
      rest_seconds: 0,
      notes: 'Inhala 4s por la nariz llenando el abdomen, exhala 6s por la boca. Toca el nombre del ejercicio para ver cómo se hace.',
    },
  ],
};
