import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import Swal from 'sweetalert2';
import {
  createEmpresaFiscalCupoAsignacion,
  getEmpresaFiscalCupoAsignaciones,
  getFiscalCupoAsignacionMovimientos,
  getFiscalCuposResumen,
  syncFiscalCupos,
  type CreateFiscalCupoAsignacionPayload,
  type FiscalCupoAsignacion,
  type FiscalCupoMovimiento,
  type FiscalCupoResumen,
} from '../../api/adminEmpresas';

type Props = { idEmpresa: number };

type AssignmentEditor = {
  cantidad: string;
  ciclo: 'MENSUAL' | 'ANUAL';
  periodoDesde: string;
  periodoHasta: string;
  motivo: string;
  referenciaExterna: string;
  idempotencyKey: string | null;
};

type ApiErrorData = { error?: unknown; message?: unknown; errors?: Record<string, unknown> };

const todayYmd = () => new Date().toISOString().slice(0, 10);

function dateText(value?: string | null) {
  if (!value) return '-';
  const date = new Date(`${String(value).slice(0, 10)}T12:00:00`);
  return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleDateString('es-CO');
}

function numberText(value?: number | null) {
  return new Intl.NumberFormat('es-CO').format(Number(value ?? 0));
}

function readApiError(error: unknown): { status?: number; data: ApiErrorData } {
  if (typeof error !== 'object' || error === null || !('response' in error)) return { data: {} };
  const response = (error as { response?: { status?: number; data?: unknown } }).response;
  const data = response?.data;
  return {
    status: response?.status,
    data: typeof data === 'object' && data !== null ? data as ApiErrorData : {},
  };
}

function safeMessage(value: unknown, fallback: string) {
  const message = String(value ?? '').trim();
  return !message || /sqlstate|stack trace|traceback|pdoexception|postgres|syntax error|\/(?:src|vendor|var)\//i.test(message)
    ? fallback
    : message;
}

function assignmentErrorMessage(error: unknown): string {
  const { status, data } = readApiError(error);
  const code = String(data.error ?? data.message ?? '');
  const known: Record<string, string> = {
    FISCAL_CUPO_CAPACIDAD_INSUFICIENTE: 'No hay cupos fiscales suficientes disponibles para esta asignación.',
    FISCAL_CUPO_SALDO_NO_VERIFICADO: 'No hay un saldo externo verificado. Actualiza la bolsa Laravel antes de asignar cupos.',
    FISCAL_CUPO_PERIODO_SOLAPADO: 'Ya existe una asignación activa que se cruza con ese período y ciclo.',
    FISCAL_CUPO_VIGENCIA_EXTERNA_INSUFICIENTE: 'Los paquetes externos vigentes no cubren todo el período solicitado.',
    FISCAL_CUPO_SUSCRIPCION_NO_ACTIVA: 'La empresa debe tener una suscripción comercial activa para recibir cupos.',
    FISCAL_CUPO_EMPRESA_NO_ACTIVA: 'La empresa no está activa para recibir cupos fiscales.',
    FISCAL_CUPO_CANTIDAD_POSITIVA_REQUERIDA: 'Ingresa una cantidad asignada mayor a cero.',
    FISCAL_CUPO_CICLO_INVALIDO: 'Selecciona un ciclo mensual o anual válido.',
    FISCAL_CUPO_PERIODO_DESDE_INVALIDO: 'La fecha inicial no es válida.',
    FISCAL_CUPO_PERIODO_HASTA_INVALIDO: 'La fecha final no es válida.',
    FISCAL_CUPO_PERIODO_INVALIDO: 'La fecha final debe ser igual o posterior a la inicial.',
    FISCAL_CUPO_MOTIVO_MINIMO_10: 'Escribe un motivo de al menos 10 caracteres.',
    FISCAL_CUPO_TEXTO_DEMASIADO_LARGO: 'Uno de los textos supera la longitud permitida.',
    FISCAL_CUPO_IDEMPOTENCY_KEY_REUTILIZADA: 'No se pudo reutilizar este intento de asignación.',
  };
  if (known[code]) return known[code];
  if (status === 503) return 'La bolsa fiscal o su integración no está disponible en este momento. Intenta más tarde.';
  return safeMessage(data.message, 'No se pudo guardar la asignación de cupos.');
}

function summaryStatusClass(summary: FiscalCupoResumen | null) {
  if (summary?.estado_externo === 'VIGENTE' && !summary.alerta_conciliacion) return 'bg-success';
  if (summary?.estado_externo === 'DESACTUALIZADO' || summary?.alerta_conciliacion) return 'bg-warning text-dark';
  return 'bg-secondary';
}

function summaryStatusLabel(summary: FiscalCupoResumen | null) {
  if (summary?.estado_externo === 'VIGENTE') return 'Vigente';
  if (summary?.estado_externo === 'DESACTUALIZADO') return 'Desactualizado';
  return 'Sin saldo verificado';
}

function emptyEditor(): AssignmentEditor {
  return {
    cantidad: '', ciclo: 'MENSUAL', periodoDesde: todayYmd(), periodoHasta: '', motivo: '', referenciaExterna: '', idempotencyKey: null,
  };
}

export default function FiscalCuposPanel({ idEmpresa }: Props) {
  const [summary, setSummary] = useState<FiscalCupoResumen | null>(null);
  const [assignments, setAssignments] = useState<FiscalCupoAsignacion[]>([]);
  const [movements, setMovements] = useState<Record<number, FiscalCupoMovimiento[]>>({});
  const [expandedMovements, setExpandedMovements] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadingMovement, setLoadingMovement] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editor, setEditor] = useState<AssignmentEditor | null>(null);
  const [editorError, setEditorError] = useState<string | null>(null);
  const syncInFlight = useRef(false);
  const saveInFlight = useRef(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [summaryResult, assignmentResult] = await Promise.all([
        getFiscalCuposResumen(),
        getEmpresaFiscalCupoAsignaciones(idEmpresa),
      ]);
      setSummary(summaryResult.resumen);
      setAssignments(assignmentResult.items ?? []);
    } catch (requestError) {
      setError(assignmentErrorMessage(requestError));
    } finally {
      setLoading(false);
    }
  }, [idEmpresa]);

  useEffect(() => { void refresh(); }, [refresh]);

  const sync = async () => {
    if (syncInFlight.current) return;
    syncInFlight.current = true;
    try {
      const confirmation = await Swal.fire({
        icon: 'question',
        title: 'Actualizar bolsa Laravel',
        text: 'Se consultará el saldo externo disponible para asignar. Esta acción no crea asignaciones.',
        showCancelButton: true,
        confirmButtonText: 'Actualizar bolsa',
        cancelButtonText: 'Cancelar',
      });
      if (!confirmation.isConfirmed) return;
      setSyncing(true);
      const result = await syncFiscalCupos();
      setSummary(result.resumen);
      await Swal.fire({ icon: 'success', title: 'Bolsa actualizada', text: 'El saldo fiscal disponible fue actualizado correctamente.' });
    } catch (requestError) {
      await Swal.fire({ icon: 'error', title: 'No se pudo actualizar', text: assignmentErrorMessage(requestError) });
    } finally {
      syncInFlight.current = false;
      setSyncing(false);
    }
  };

  const toggleMovements = async (assignment: FiscalCupoAsignacion) => {
    if (expandedMovements === assignment.id_asignacion) {
      setExpandedMovements(null);
      return;
    }
    setExpandedMovements(assignment.id_asignacion);
    if (movements[assignment.id_asignacion]) return;
    setLoadingMovement(assignment.id_asignacion);
    try {
      const result = await getFiscalCupoAsignacionMovimientos(assignment.id_asignacion);
      setMovements((current) => ({ ...current, [assignment.id_asignacion]: result.items ?? [] }));
    } catch (requestError) {
      setExpandedMovements(null);
      await Swal.fire({ icon: 'error', title: 'No se pudo consultar', text: assignmentErrorMessage(requestError) });
    } finally {
      setLoadingMovement(null);
    }
  };

  const saveAssignment = async () => {
    if (!editor || saving || saveInFlight.current) return;
    if (editor.motivo.trim().length < 10) {
      setEditorError('Escribe un motivo de al menos 10 caracteres.');
      return;
    }
    saveInFlight.current = true;
    try {
      const confirmation = await Swal.fire({
        icon: 'warning',
        title: 'Confirmar asignación de cupos',
        html: `<div style="text-align:left">Asignar <b>${editor.cantidad || '0'}</b> emisiones con ciclo <b>${editor.ciclo.toLowerCase()}</b> desde <b>${editor.periodoDesde || '-'}</b> hasta <b>${editor.periodoHasta || '-'}</b>.</div>`,
        showCancelButton: true,
        confirmButtonText: 'Asignar cupos',
        cancelButtonText: 'Cancelar',
      });
      if (!confirmation.isConfirmed) return;

      const idempotencyKey = editor.idempotencyKey ?? crypto.randomUUID();
      setEditor((current) => current ? { ...current, idempotencyKey } : current);
      setSaving(true);
      setEditorError(null);
      const payload: CreateFiscalCupoAsignacionPayload = {
        cantidad_asignada: Number(editor.cantidad),
        ciclo: editor.ciclo,
        periodo_desde: editor.periodoDesde,
        periodo_hasta: editor.periodoHasta,
        motivo: editor.motivo.trim(),
        referencia_externa: editor.referenciaExterna.trim() || undefined,
        idempotency_key: idempotencyKey,
      };
      const result = await createEmpresaFiscalCupoAsignacion(idEmpresa, payload);
      setSummary(result.resumen);
      setEditor(null);
      await refresh();
      await Swal.fire({ icon: 'success', title: 'Cupos asignados', text: 'La asignación quedó registrada para esta empresa.' });
    } catch (requestError) {
      setEditorError(assignmentErrorMessage(requestError));
    } finally {
      saveInFlight.current = false;
      setSaving(false);
    }
  };

  return <div>
    <div className="d-flex align-items-start justify-content-between gap-2 flex-wrap mb-3">
      <div><h5 className="mb-1">Cupos fiscales</h5><div className="text-muted small">Bolsa Laravel y asignaciones internas auditadas por empresa.</div></div>
      <div className="d-flex gap-2 flex-wrap">
        <button type="button" className="btn btn-outline-primary btn-sm" onClick={() => void refresh()} disabled={loading || syncing || saving}>{loading ? 'Actualizando...' : 'Actualizar'}</button>
        <button type="button" className="btn btn-outline-secondary btn-sm" onClick={() => void sync()} disabled={syncing || saving}>{syncing ? 'Actualizando bolsa...' : 'Actualizar bolsa Laravel'}</button>
        <button type="button" className="btn btn-primary btn-sm" onClick={() => { setEditor(emptyEditor()); setEditorError(null); }} disabled={saving}>Asignar cupos</button>
      </div>
    </div>

    {error && <div className="alert alert-danger d-flex align-items-center justify-content-between gap-2" role="alert"><span>{error}</span><button type="button" className="btn btn-outline-danger btn-sm" onClick={() => void refresh()} disabled={loading}>Reintentar</button></div>}

    {summary && <>
      {(summary.estado_externo === 'DESACTUALIZADO' || summary.estado_externo === 'SIN_SALDO_VERIFICADO' || summary.alerta_conciliacion) && (
        <div className={`alert ${summary.alerta_conciliacion ? 'alert-warning' : 'alert-info'} py-2`} role="status">
          {summary.alerta_conciliacion
            ? 'Hay más cupos comprometidos que saldo externo disponible. No se podrán crear nuevas asignaciones hasta conciliar la bolsa.'
            : summary.estado_externo === 'DESACTUALIZADO'
              ? 'El último saldo externo está desactualizado. Actualiza la bolsa Laravel antes de asignar cupos.'
              : 'Aún no hay un saldo externo verificado. Actualiza la bolsa Laravel antes de asignar cupos.'}
        </div>
      )}
      <div className="row g-3 mb-3">
        <div className="col-12 col-md-4"><div className="card h-100"><div className="card-body"><div className="text-muted small">Saldo externo Laravel</div><div className="fs-4 fw-bold">{summary.saldo_externo_laravel === null ? 'Sin verificar' : numberText(summary.saldo_externo_laravel)}</div></div></div></div>
        <div className="col-12 col-md-4"><div className="card h-100"><div className="card-body"><div className="text-muted small">Comprometido internamente</div><div className="fs-4 fw-bold">{numberText(summary.comprometido_internamente)}</div></div></div></div>
        <div className="col-12 col-md-4"><div className="card h-100"><div className="card-body"><div className="d-flex justify-content-between gap-2"><div className="text-muted small">Disponible para asignar</div><span className={`badge ${summaryStatusClass(summary)}`}>{summaryStatusLabel(summary)}</span></div><div className="fs-4 fw-bold">{summary.disponible_para_asignar === null ? '-' : numberText(summary.disponible_para_asignar)}</div><div className="small text-muted mt-1">Última sincronización: {dateText(summary.ultima_sincronizacion_exitosa?.consultado_at)}</div></div></div></div>
      </div>
    </>}

    {loading && !summary ? <div className="py-4">Cargando cupos fiscales...</div> : <div className="card"><div className="card-body">
      <div className="d-flex justify-content-between align-items-center gap-2 flex-wrap mb-3"><div><div className="fw-bold">Historial de asignaciones</div><div className="text-muted small">Los cupos se asignan desde Control; no se escriben en la base tenant.</div></div><span className="badge text-bg-light border">{assignments.length} registros</span></div>
      <div className="table-responsive"><table className="table table-sm align-middle mb-0"><thead><tr><th>Período</th><th>Ciclo</th><th>Asignada</th><th>Reservada</th><th>Consumida</th><th>Disponible</th><th>Estado</th><th>Plan</th><th>Motivo / actor</th><th>Acciones</th></tr></thead><tbody>
        {assignments.length === 0 ? <tr><td colSpan={10} className="text-muted py-3">No hay asignaciones fiscales para esta empresa.</td></tr> : assignments.map((assignment) => <Fragment key={assignment.id_asignacion}>
          <tr>
            <td><div>{dateText(assignment.periodo_desde)} — {dateText(assignment.periodo_hasta)}</div><div className="small text-muted">{dateText(assignment.created_at)}</div></td>
            <td>{assignment.ciclo}</td><td>{numberText(assignment.cantidad_asignada)}</td><td>{numberText(assignment.cantidad_reservada)}</td><td>{numberText(assignment.cantidad_consumida)}</td><td className="fw-semibold">{numberText(assignment.cantidad_disponible)}</td>
            <td><span className={`badge ${assignment.estado === 'ACTIVA' ? 'bg-success' : 'bg-secondary'}`}>{assignment.estado}</span></td>
            <td>{assignment.suscripcion?.codigo_plan || '-'}</td>
            <td><div>{assignment.motivo}</div><div className="small text-muted">{assignment.actor?.email || '-'}{assignment.referencia_externa ? ` · ${assignment.referencia_externa}` : ''}</div></td>
            <td><button type="button" className="btn btn-outline-primary btn-sm" onClick={() => void toggleMovements(assignment)} disabled={loadingMovement === assignment.id_asignacion} aria-expanded={expandedMovements === assignment.id_asignacion}>{loadingMovement === assignment.id_asignacion ? 'Consultando...' : expandedMovements === assignment.id_asignacion ? 'Ocultar movimientos' : 'Ver movimientos'}</button></td>
          </tr>
          {expandedMovements === assignment.id_asignacion && <tr><td colSpan={10} className="bg-body-tertiary p-3">
            <div className="fw-semibold small mb-2">Movimientos de la asignación</div>
            {!movements[assignment.id_asignacion] ? <div className="text-muted small">Cargando movimientos...</div> : movements[assignment.id_asignacion].length === 0 ? <div className="text-muted small">No hay movimientos para esta asignación.</div> : <div className="table-responsive"><table className="table table-sm mb-0"><thead><tr><th>Fecha</th><th>Tipo</th><th>Cantidad</th><th>Saldo</th><th>Motivo</th><th>Actor</th></tr></thead><tbody>{movements[assignment.id_asignacion].map((movement) => <tr key={movement.id_movimiento}><td>{dateText(movement.created_at)}</td><td>{movement.tipo}</td><td>{numberText(movement.cantidad)}</td><td>{numberText(movement.saldo_posterior)}</td><td>{movement.motivo}</td><td>{movement.actor?.email || '-'}</td></tr>)}</tbody></table></div>}
            {assignment.respaldos && assignment.respaldos.length > 0 && <div className="small mt-3"><b>Respaldos externos:</b> {assignment.respaldos.map((backing) => `${backing.nombre_paquete || backing.codigo_paquete || backing.id_compra_laravel || 'Paquete'} (${numberText(backing.cantidad_respaldada)})`).join(', ')}</div>}
          </td></tr>}
        </Fragment>)}
      </tbody></table></div>
    </div></div>}

    {editor && <div className="modal d-block" tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="fiscal-cupos-editor-title"><div className="modal-dialog modal-lg"><div className="modal-content"><div className="modal-header"><h5 id="fiscal-cupos-editor-title" className="modal-title">Asignar cupos fiscales</h5><button type="button" className="btn-close" aria-label="Cerrar" onClick={() => !saving && setEditor(null)} disabled={saving} /></div><div className="modal-body">
      <p className="text-muted small">La disponibilidad es una guía; el backend valida saldo, suscripción, vigencia y solapamientos antes de guardar.</p>
      {editorError && <div className="alert alert-warning py-2" role="alert">{editorError}</div>}
      <div className="row g-3">
        <div className="col-12 col-md-6"><label className="form-label" htmlFor="fiscal-cupos-cantidad">Cantidad asignada</label><input id="fiscal-cupos-cantidad" type="number" min="1" step="1" className="form-control" value={editor.cantidad} disabled={saving} onChange={(event) => setEditor({ ...editor, cantidad: event.target.value })} /></div>
        <div className="col-12 col-md-6"><label className="form-label" htmlFor="fiscal-cupos-ciclo">Ciclo</label><select id="fiscal-cupos-ciclo" className="form-select" value={editor.ciclo} disabled={saving} onChange={(event) => setEditor({ ...editor, ciclo: event.target.value === 'ANUAL' ? 'ANUAL' : 'MENSUAL' })}><option value="MENSUAL">Mensual</option><option value="ANUAL">Anual</option></select></div>
        <div className="col-12 col-md-6"><label className="form-label" htmlFor="fiscal-cupos-desde">Período desde</label><input id="fiscal-cupos-desde" type="date" className="form-control" value={editor.periodoDesde} disabled={saving} onChange={(event) => setEditor({ ...editor, periodoDesde: event.target.value })} /></div>
        <div className="col-12 col-md-6"><label className="form-label" htmlFor="fiscal-cupos-hasta">Período hasta</label><input id="fiscal-cupos-hasta" type="date" className="form-control" value={editor.periodoHasta} disabled={saving} onChange={(event) => setEditor({ ...editor, periodoHasta: event.target.value })} /></div>
        <div className="col-12"><label className="form-label" htmlFor="fiscal-cupos-motivo">Motivo</label><textarea id="fiscal-cupos-motivo" className="form-control" rows={3} required value={editor.motivo} disabled={saving} onChange={(event) => setEditor({ ...editor, motivo: event.target.value })} /><div className="form-text">Obligatorio. Explica el acuerdo comercial o la razón administrativa.</div></div>
        <div className="col-12"><label className="form-label" htmlFor="fiscal-cupos-referencia">Referencia externa <span className="text-muted">(opcional)</span></label><input id="fiscal-cupos-referencia" className="form-control" value={editor.referenciaExterna} disabled={saving} onChange={(event) => setEditor({ ...editor, referenciaExterna: event.target.value })} /></div>
      </div>
    </div><div className="modal-footer"><button type="button" className="btn btn-outline-secondary" onClick={() => setEditor(null)} disabled={saving}>Cancelar</button><button type="button" className="btn btn-primary" onClick={() => void saveAssignment()} disabled={saving}>{saving ? 'Asignando...' : 'Confirmar asignación'}</button></div></div></div></div>}
  </div>;
}
