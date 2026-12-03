import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import type { RootState } from '../../store/store';
import Swal from 'sweetalert2';
import PageLayout from '../../layout/PageLayout';
import {
    TIPO_NEGOCIO_LABELS,
    getFiscalCuposResumen,
    listEmpresas,
    setEmpresaEstado,
    type Empresa,
    type FiscalCupoResumen,
    type TipoNegocio,
} from '../../api/adminEmpresas';

const valueOrDash = (value?: string | null) => {
    const text = String(value ?? '').trim();
    return text || '-';
};

export default function EmpresasPage() {
    const adminEmail = useSelector((s: RootState) => s.adminAuth.admin?.email) ?? '';
    const [q, setQ] = useState('');
    const [items, setItems] = useState<Empresa[]>([]);
    const [total, setTotal] = useState(0);
    const [limit, setLimit] = useState(25);
    const [offset, setOffset] = useState(0);
    const [loading, setLoading] = useState(false);
    const [fiscalSummary, setFiscalSummary] = useState<FiscalCupoResumen | null>(null);
    const [fiscalSummaryLoaded, setFiscalSummaryLoaded] = useState(false);

    const page = useMemo(() => Math.floor(offset / limit) + 1, [offset, limit]);
    const pages = useMemo(() => Math.max(1, Math.ceil(total / limit)), [total, limit]);
    const from = total === 0 ? 0 : offset + 1;
    const to = Math.min(offset + items.length, total);

    const load = async (nextOffset = offset, nextLimit = limit, nextQ = q) => {
        setLoading(true);
        try {
            const r = await listEmpresas({ q: nextQ.trim() || undefined, limit: nextLimit, offset: nextOffset });
            setItems(r.items ?? []);
            setTotal(Number(r.total ?? 0));
            setLimit(Number(r.limit ?? nextLimit));
            setOffset(Number(r.offset ?? nextOffset));
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => { load(0, limit); }, []); // eslint-disable-line

    useEffect(() => {
        let active = true;
        void getFiscalCuposResumen()
            .then((result) => {
                if (active) setFiscalSummary(result.resumen);
            })
            .catch(() => {
                if (active) setFiscalSummary(null);
            })
            .finally(() => {
                if (active) setFiscalSummaryLoaded(true);
            });
        return () => { active = false; };
    }, []);

    const onBuscar = async () => {
        await load(0, limit, q);
    };

    const onLimitChange = async (value: number) => {
        await load(0, value, q);
    };

    const onToggleEstado = async (e: Empresa) => {
        const next = e.estado ? 0 : 1;
        const label = next ? 'ACTIVAR' : 'DESACTIVAR';

        const ok = await Swal.fire({
            title: `${label} empresa`,
            text: `${e.nombre} (ID ${e.id_empresa})`,
            icon: 'warning',
            showCancelButton: true,
            confirmButtonText: 'Si, confirmar',
            cancelButtonText: 'Cancelar',
        });

        if (!ok.isConfirmed) return;

        await setEmpresaEstado(e.id_empresa, next as 0 | 1);
        await load(offset, limit, q);
    };

    return (
        <PageLayout
            title="Empresas"
            right={<div style={{ fontSize: 12, opacity: 0.7 }}>Sesion: {adminEmail}</div>}
        >
            <form
                className="d-flex gap-2 align-items-end mb-3 flex-wrap"
                onSubmit={(e) => {
                    e.preventDefault();
                    onBuscar();
                }}
            >
                <div style={{ minWidth: 280, maxWidth: 520, flex: '1 1 420px' }}>
                    <label className="form-label small mb-1">Buscar</label>
                    <input
                        className="form-control"
                        placeholder="Nombre, correo, NIT, codigo, telefono o ciudad"
                        value={q}
                        onChange={(e) => setQ(e.target.value)}
                    />
                </div>
                <div style={{ width: 120 }}>
                    <label className="form-label small mb-1">Mostrar</label>
                    <select
                        className="form-select"
                        value={limit}
                        onChange={(e) => onLimitChange(Number(e.target.value))}
                    >
                        <option value={25}>25</option>
                        <option value={50}>50</option>
                    </select>
                </div>
                <button className="btn btn-primary" type="submit" disabled={loading}>
                    Buscar
                </button>
                <button
                    className="btn btn-outline-secondary"
                    type="button"
                    disabled={loading || (!q && offset === 0)}
                    onClick={() => {
                        setQ('');
                        load(0, limit, '');
                    }}
                >
                    Limpiar
                </button>
                <div className="ms-auto d-flex align-items-center gap-3" style={{ fontSize: 12 }}>
                    <div
                        className={`border rounded ${fiscalSummary?.estado_externo === 'DESACTUALIZADO' || fiscalSummary?.alerta_conciliacion ? 'border-warning' : ''}`}
                        title="Cupos fiscales Laravel disponibles para asignar a empresas. El backend ya descuenta los cupos comprometidos internamente."
                        style={{ fontSize: '15.6px', padding: '0.325rem 0.65rem' }}
                    >
                        <span className="text-muted me-1">FE disponibles:</span>
                        <strong>
                            {!fiscalSummaryLoaded
                                ? '...'
                                : fiscalSummary?.disponible_para_asignar === null || fiscalSummary?.disponible_para_asignar === undefined
                                    ? 'Sin verificar'
                                    : Number(fiscalSummary.disponible_para_asignar).toLocaleString('es-CO')}
                        </strong>
                    </div>
                    <div style={{ opacity: 0.7 }}>
                        Total: {total}
                    </div>
                </div>
            </form>

            <div className="table-responsive">
                <table className="table table-sm align-middle">
                    <thead>
                        <tr>
                            <th style={{ width: 70 }}>ID</th>
                            <th style={{ minWidth: 240 }}>Empresa</th>
                            <th style={{ minWidth: 160 }}>Tipo de negocio</th>
                            <th style={{ minWidth: 220 }}>Contacto</th>
                            <th style={{ minWidth: 240 }}>Ubicacion</th>
                            <th style={{ width: 140 }}>Estado</th>
                            <th style={{ minWidth: 190, width: 190 }} />
                        </tr>
                    </thead>
                    <tbody>
                        {loading ? (
                            <tr><td colSpan={7} className="py-4">Cargando...</td></tr>
                        ) : items.length === 0 ? (
                            <tr><td colSpan={7} className="py-4">Sin resultados</td></tr>
                        ) : (
                            items.map(e => {
                                const tipoNegocio = (e.tipo_negocio ?? 'GENERAL') as TipoNegocio;
                                return (
                                <tr key={e.id_empresa}>
                                    <td>{e.id_empresa}</td>
                                    <td>
                                        <div style={{ fontWeight: 700 }}>{e.nombre}</div>
                                        <div className="text-muted" style={{ fontSize: 12 }}>
                                            Codigo: {valueOrDash(e.codigo)}
                                        </div>
                                        <div className="text-muted" style={{ fontSize: 12 }}>
                                            NIT / Documento: {valueOrDash(e.nit)}
                                        </div>
                                    </td>
                                    <td>
                                        <span className="badge text-bg-light border">
                                            {tipoNegocio in TIPO_NEGOCIO_LABELS
                                                ? TIPO_NEGOCIO_LABELS[tipoNegocio]
                                                : valueOrDash(e.tipo_negocio)}
                                        </span>
                                        <div className="text-muted mt-1" style={{ fontSize: 12 }}>
                                            {valueOrDash(tipoNegocio)}
                                        </div>
                                    </td>
                                    <td>
                                        <div>Tel: {valueOrDash(e.telefono)}</div>
                                        <div className="text-muted" style={{ fontSize: 12 }}>
                                            Email: {valueOrDash(e.usuarios_emails)}
                                        </div>
                                        <div className="text-muted" style={{ fontSize: 12 }}>
                                            {valueOrDash(e.direccion)}
                                        </div>
                                    </td>
                                    <td>
                                        <div>{valueOrDash(e.departamento_nombre ?? e.codigo_departamento)}</div>
                                        <div className="text-muted" style={{ fontSize: 12 }}>
                                            {valueOrDash(e.municipio_nombre ?? e.codigo_municipio)}
                                        </div>
                                        <div className="text-muted" style={{ fontSize: 12 }}>
                                            Barrio: {valueOrDash(e.barrio)}
                                        </div>
                                    </td>
                                    <td>
                                        {e.estado ? (
                                            <span className="badge text-bg-success">Activa</span>
                                        ) : (
                                            <span className="badge text-bg-danger">Inactiva</span>
                                        )}
                                    </td>
                                    <td className="text-end">
                                        <div className="d-inline-flex align-items-center justify-content-end gap-2 flex-nowrap">
                                            <a className="btn btn-outline-primary btn-sm text-nowrap" href={`#/empresas/${e.id_empresa}`}>
                                                Configurar
                                            </a>
                                            <button
                                                className={`btn btn-sm text-nowrap ${e.estado ? 'btn-outline-danger' : 'btn-outline-success'}`}
                                                type="button"
                                                onClick={() => onToggleEstado(e)}
                                            >
                                                {e.estado ? 'Desactivar' : 'Activar'}
                                            </button>
                                        </div>
                                    </td>
                                </tr>
                                );
                            })
                        )}
                    </tbody>
                </table>
            </div>

            <div className="d-flex align-items-center justify-content-between gap-2 mt-2 flex-wrap">
                <div style={{ fontSize: 12, opacity: 0.75 }}>
                    Mostrando {from}-{to} de {total}
                </div>
                <div className="d-flex align-items-center gap-2">
                    <button
                        className="btn btn-outline-secondary btn-sm"
                        disabled={page <= 1 || loading}
                        onClick={() => load(Math.max(0, offset - limit), limit, q)}
                    >
                        Anterior
                    </button>
                    <div style={{ fontSize: 12, opacity: 0.75 }}>
                        Pagina {page} de {pages}
                    </div>
                    <button
                        className="btn btn-outline-secondary btn-sm"
                        disabled={page >= pages || loading}
                        onClick={() => load(offset + limit, limit, q)}
                    >
                        Siguiente
                    </button>
                </div>
            </div>
        </PageLayout>
    );
}
