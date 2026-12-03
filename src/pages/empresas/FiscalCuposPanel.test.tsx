import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import Swal from 'sweetalert2';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createEmpresaFiscalCupoAsignacion,
  getEmpresaFiscalCupoAsignaciones,
  getFiscalCupoAsignacionMovimientos,
  getFiscalCuposResumen,
  syncFiscalCupos,
} from '../../api/adminEmpresas';
import FiscalCuposPanel from './FiscalCuposPanel';

vi.mock('sweetalert2', () => ({ default: { fire: vi.fn(() => Promise.resolve({ isConfirmed: true })) } }));
vi.mock('../../api/adminEmpresas', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/adminEmpresas')>();
  return {
    ...actual,
    getFiscalCuposResumen: vi.fn(), syncFiscalCupos: vi.fn(),
    getEmpresaFiscalCupoAsignaciones: vi.fn(), createEmpresaFiscalCupoAsignacion: vi.fn(),
    getFiscalCupoAsignacionMovimientos: vi.fn(),
  };
});

const summaryMock = vi.mocked(getFiscalCuposResumen);
const syncMock = vi.mocked(syncFiscalCupos);
const assignmentsMock = vi.mocked(getEmpresaFiscalCupoAsignaciones);
const createMock = vi.mocked(createEmpresaFiscalCupoAsignacion);
const movementsMock = vi.mocked(getFiscalCupoAsignacionMovimientos);
const swalMock = vi.mocked(Swal.fire);

const summary = {
  saldo_externo_laravel: 1000,
  comprometido_internamente: 300,
  disponible_para_asignar: 700,
  estado_externo: 'VIGENTE',
  ultima_sincronizacion_exitosa: { id_sincronizacion: 10, consultado_at: '2026-11-25T10:00:00Z' },
  ultima_consulta: null,
  alerta_conciliacion: false,
} as const;

const assignment = {
  id_asignacion: 41,
  id_empresa: 7,
  suscripcion: { id_suscripcion: 4, id_plan: 1, codigo_plan: 'ESENCIAL' },
  ciclo: 'MENSUAL' as const,
  periodo_desde: '2026-11-25',
  periodo_hasta: '2026-12-24',
  cantidad_asignada: 300,
  cantidad_reservada: 0,
  cantidad_consumida: 0,
  cantidad_disponible: 300,
  estado: 'ACTIVA',
  motivo: 'Cupos fiscales mensuales acordados con el cliente',
  referencia_externa: 'ACUERDO-001',
  actor: { id_superadmin: 1, email: 'admin@bersano.test' },
  created_at: '2026-11-25T10:00:00Z',
} as const;

async function fillAssignmentForm() {
  fireEvent.click(await screen.findByRole('button', { name: 'Asignar cupos' }));
  fireEvent.change(screen.getByLabelText('Cantidad asignada'), { target: { value: '300' } });
  fireEvent.change(screen.getByLabelText('Período hasta'), { target: { value: '2026-12-24' } });
  fireEvent.change(screen.getByLabelText('Motivo'), { target: { value: 'Cupos fiscales mensuales acordados con el cliente' } });
}

describe('FiscalCuposPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    summaryMock.mockResolvedValue({ ok: true, resumen: summary });
    assignmentsMock.mockResolvedValue({ ok: true, id_empresa: 7, items: [assignment] });
    syncMock.mockResolvedValue({ ok: true, sincronizacion: { id_sincronizacion: 11 }, resumen: summary });
    createMock.mockResolvedValue({ ok: true, item: assignment, resumen: summary });
    movementsMock.mockResolvedValue({ ok: true, id_asignacion: 41, items: [] });
    swalMock.mockResolvedValue({ isConfirmed: true } as never);
    vi.spyOn(globalThis.crypto, 'randomUUID').mockReturnValue('uuid-asignacion-1');
  });

  it('carga el resumen de bolsa y el historial de la empresa', async () => {
    render(<FiscalCuposPanel idEmpresa={7} />);
    expect(await screen.findByText('Saldo externo Laravel')).toBeInTheDocument();
    expect(screen.getByText('1.000')).toBeInTheDocument();
    expect(screen.getByText('Cupos fiscales mensuales acordados con el cliente')).toBeInTheDocument();
    expect(summaryMock).toHaveBeenCalledTimes(1);
    expect(assignmentsMock).toHaveBeenCalledWith(7);
  });

  it('sincroniza la bolsa solo después de confirmación', async () => {
    render(<FiscalCuposPanel idEmpresa={7} />);
    await screen.findByText('Saldo externo Laravel');
    fireEvent.click(screen.getByRole('button', { name: 'Actualizar bolsa Laravel' }));
    await waitFor(() => expect(syncMock).toHaveBeenCalledTimes(1));
    expect(swalMock).toHaveBeenCalledWith(expect.objectContaining({ title: 'Actualizar bolsa Laravel' }));
  });

  it('crea una asignación con una llave idempotente única', async () => {
    render(<FiscalCuposPanel idEmpresa={7} />);
    await fillAssignmentForm();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar asignación' }));
    await waitFor(() => expect(createMock).toHaveBeenCalledTimes(1));
    expect(createMock).toHaveBeenCalledWith(7, expect.objectContaining({
      cantidad_asignada: 300,
      ciclo: 'MENSUAL',
      periodo_desde: expect.any(String),
      periodo_hasta: '2026-12-24',
      idempotency_key: 'uuid-asignacion-1',
    }));
  });

  it('bloquea un segundo envío mientras la asignación se está guardando', async () => {
    createMock.mockReturnValueOnce(new Promise<never>(() => {}));
    render(<FiscalCuposPanel idEmpresa={7} />);
    await fillAssignmentForm();
    const submit = screen.getByRole('button', { name: 'Confirmar asignación' });
    fireEvent.click(submit);
    fireEvent.click(submit);
    await waitFor(() => expect(createMock).toHaveBeenCalledTimes(1));
    expect(screen.getByRole('button', { name: 'Asignando...' })).toBeDisabled();
  });

  it('conserva el formulario y muestra el bloqueo seguro de un 409', async () => {
    createMock.mockRejectedValue({ response: { status: 409, data: { error: 'FISCAL_CUPO_CAPACIDAD_INSUFICIENTE' } } });
    render(<FiscalCuposPanel idEmpresa={7} />);
    await fillAssignmentForm();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar asignación' }));
    expect(await screen.findByText('No hay cupos fiscales suficientes disponibles para esta asignación.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(screen.getByDisplayValue('300')).toBeInTheDocument();
  });

  it.each([
    [422, { error: 'FISCAL_CUPO_PERIODO_INVALIDO' }, 'La fecha final debe ser igual o posterior a la inicial.'],
    [503, { error: 'FISCAL_LARAVEL_TIMEOUT' }, 'La bolsa fiscal o su integración no está disponible en este momento. Intenta más tarde.'],
  ])('muestra un error seguro para HTTP %s', async (status, data, expected) => {
    createMock.mockRejectedValue({ response: { status, data } });
    render(<FiscalCuposPanel idEmpresa={7} />);
    await fillAssignmentForm();
    fireEvent.click(screen.getByRole('button', { name: 'Confirmar asignación' }));
    expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
