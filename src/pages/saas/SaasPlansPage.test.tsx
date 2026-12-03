import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import Swal from 'sweetalert2';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import SaasPlansPage from './SaasPlansPage';
import {
  getPlanCapabilities,
  getPlanPublicProfile,
  importPlanPublicFeatures,
  listAvailablePlanPublicFeatures,
  listSaasPlanPublicFamilies,
  listarPlanesSaas,
  savePlanPublicProfile,
  type SaasPlan,
  type SaasPlanPublicBenefit,
} from '../../api/adminSaas';

vi.mock('sweetalert2', () => ({
  default: {
    fire: vi.fn(() => Promise.resolve({ isConfirmed: true })),
  },
}));

vi.mock('../../api/adminSaas', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../api/adminSaas')>();
  return {
    ...actual,
    listarPlanesSaas: vi.fn(),
    crearPlanSaas: vi.fn(),
    actualizarPlanSaas: vi.fn(),
    getPlanCapabilities: vi.fn(),
    savePlanCapabilities: vi.fn(),
    getPlanPublicProfile: vi.fn(),
    savePlanPublicProfile: vi.fn(),
    listAvailablePlanPublicFeatures: vi.fn(),
    importPlanPublicFeatures: vi.fn(),
    listSaasPlanPublicFamilies: vi.fn(),
    createSaasPlanPublicFamily: vi.fn(),
    updateSaasPlanPublicFamily: vi.fn(),
  };
});

const listarPlanesSaasMock = vi.mocked(listarPlanesSaas);
const getPlanCapabilitiesMock = vi.mocked(getPlanCapabilities);
const getPlanPublicProfileMock = vi.mocked(getPlanPublicProfile);
const savePlanPublicProfileMock = vi.mocked(savePlanPublicProfile);
const listAvailablePlanPublicFeaturesMock = vi.mocked(listAvailablePlanPublicFeatures);
const importPlanPublicFeaturesMock = vi.mocked(importPlanPublicFeatures);
const listSaasPlanPublicFamiliesMock = vi.mocked(listSaasPlanPublicFamilies);
const swalFireMock = vi.mocked(Swal.fire);

const plan: SaasPlan = {
  id_plan: 10,
  codigo: 'PRO',
  nombre: 'Bersano POS Pro',
  descripcion: 'Plan con funciones avanzadas.',
  precio_mensual: 100000,
  precio_anual: 1100000,
  usuarios_incluidos: 5,
  precio_usuario_extra_mensual: 0,
  precio_usuario_extra_anual: 0,
  whatsapp_incluido: true,
  visible_publico: true,
  precio_whatsapp_mensual: 0,
  precio_whatsapp_anual: 0,
  activo: true,
  orden: 20,
  landing_titulo: 'Bersano POS Pro',
  landing_resumen: 'Plan con funciones avanzadas.',
  landing_icono: 'storefront',
  landing_destacado: true,
  landing_etiqueta: 'PRO',
  landing_cta_texto: 'Solicitar mensual',
};

const beneficios: SaasPlanPublicBenefit[] = [
  {
    id_beneficio: 1,
    id_funcion_publica: 101,
    codigo_funcion_publica: 'VENTAS_POS_RAPIDAS',
    codigo_capacidad: null,
    titulo: 'Ventas POS rapidas',
    descripcion: 'Registra ventas de mostrador con productos, medios de pago y comprobantes.',
    icono: 'check_circle',
    incluido: true,
    orden: 10,
  },
  {
    id_beneficio: 2,
    codigo_capacidad: 'PRECONTABILIDAD',
    titulo: 'Precontabilidad',
    descripcion: 'Prepara informacion para el contador sin convertir el POS en software contable.',
    icono: 'account_tree',
    incluido: true,
    orden: 20,
  },
  {
    id_beneficio: 3,
    codigo_capacidad: null,
    titulo: 'Comprobantes por WhatsApp',
    descripcion: 'Permite enviar comprobantes por WhatsApp cuando el plan lo incluye.',
    icono: 'chat',
    incluido: false,
    orden: 30,
  },
];

const availableFeatures = [
  {
    id_funcion_publica: 101,
    codigo: 'VENTAS_POS_RAPIDAS',
    titulo: 'Ventas POS rapidas',
    descripcion: 'Registra ventas de mostrador con productos, medios de pago y comprobantes.',
    icono: 'point_of_sale',
    codigo_capacidad: null,
    orden: 10,
    activa: true,
    importada: true,
  },
  {
    id_funcion_publica: 102,
    codigo: 'COMPRAS_OPERATIVAS',
    titulo: 'Compras operativas',
    descripcion: 'Gestiona compras y proveedores.',
    icono: 'shopping_cart',
    codigo_capacidad: null,
    orden: 20,
    activa: true,
    importada: false,
  },
  {
    id_funcion_publica: 103,
    codigo: 'PRECONTABILIDAD',
    titulo: 'Precontabilidad para contador',
    descripcion: 'Prepara información contable para revisión.',
    icono: 'account_tree',
    codigo_capacidad: 'PRECONTABILIDAD',
    orden: 30,
    activa: true,
    importada: false,
  },
];

const ofertas = {
  MENSUAL: { ciclo: 'MENSUAL' as const, precio_cobrado: 100000, precio_equivalente_mensual: 100000, emisiones_facturacion_electronica: 600, beneficio_emisiones: { titulo: '600 emisiones de facturación electrónica mensuales', descripcion: 'Incluye emisiones mensuales.', icono: 'receipt_long' }, activa_publicamente: true },
  ANUAL: { ciclo: 'ANUAL' as const, precio_cobrado: 1100000, precio_equivalente_mensual: 91666.67, emisiones_facturacion_electronica: 7200, beneficio_emisiones: { titulo: '7.200 emisiones de facturación electrónica anuales', descripcion: 'Incluye emisiones anuales.', icono: 'receipt_long' }, activa_publicamente: true },
};

function mockHappyPath(profileBenefits = beneficios) {
  listarPlanesSaasMock.mockResolvedValue({ ok: true, items: [plan] });
  getPlanCapabilitiesMock.mockResolvedValue({ ok: true, items: [] });
  getPlanPublicProfileMock.mockResolvedValue({
    ok: true,
    plan,
    beneficios: profileBenefits,
    ofertas_por_ciclo: ofertas,
  });
  savePlanPublicProfileMock.mockResolvedValue({
    ok: true,
    plan,
    beneficios: profileBenefits,
    ofertas_por_ciclo: ofertas,
  });
  listSaasPlanPublicFamiliesMock.mockResolvedValue({ ok: true, items: [
    { id_familia_publica: 1, codigo: 'POS', nombre: 'Planes POS', descripcion: null, orden: 10, activa: true },
  ] });
  listAvailablePlanPublicFeaturesMock.mockResolvedValue({ ok: true, items: availableFeatures });
  importPlanPublicFeaturesMock.mockResolvedValue({
    ok: true,
    plan,
    beneficios: [
      ...beneficios,
      {
        id_beneficio: 4,
        id_funcion_publica: 102,
        codigo_funcion_publica: 'COMPRAS_OPERATIVAS',
        codigo_capacidad: null,
        titulo: 'Compras operativas',
        descripcion: 'Gestiona compras y proveedores.',
        icono: 'shopping_cart',
        incluido: true,
        orden: 40,
      },
      {
        id_beneficio: 5,
        id_funcion_publica: 103,
        codigo_funcion_publica: 'PRECONTABILIDAD',
        codigo_capacidad: 'PRECONTABILIDAD',
        titulo: 'Precontabilidad para contador',
        descripcion: 'Prepara información contable para revisión.',
        icono: 'account_tree',
        incluido: true,
        orden: 50,
      },
    ],
    ofertas_por_ciclo: ofertas,
    importadas: 2,
  });
}

async function openPublicEditor() {
  render(<SaasPlansPage />);
  fireEvent.click(await screen.findByRole('button', { name: 'Editar' }));
  fireEvent.click(await screen.findByRole('tab', { name: 'Presentacion publica' }));
  await screen.findByText('Matriz editorial de funciones');
}

describe('SaasPlansPage public profile editor', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockHappyPath();
  });

  it('carga la matriz completa de beneficios', async () => {
    await openPublicEditor();

    expect(screen.getByDisplayValue('Ventas POS rapidas')).toBeInTheDocument();
    expect(screen.getAllByDisplayValue('Precontabilidad').length).toBeGreaterThan(0);
    expect(screen.getByDisplayValue('Comprobantes por WhatsApp')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Prepara informacion para el contador sin convertir el POS en software contable.')).toBeInTheDocument();
  });

  it('abre el catálogo de funciones existentes y permite filtrarlo', async () => {
    await openPublicEditor();

    fireEvent.click(screen.getByRole('button', { name: 'Agregar funciones existentes' }));
    expect(await screen.findByRole('dialog', { name: 'Agregar funciones existentes' })).toBeInTheDocument();
    expect(listAvailablePlanPublicFeaturesMock).toHaveBeenCalledWith(10);
    expect(screen.getByText('Compras operativas')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Buscar función'), { target: { value: 'contador' } });
    expect(screen.getByText('Precontabilidad para contador')).toBeInTheDocument();
    expect(screen.queryByText('Compras operativas')).not.toBeInTheDocument();
  });

  it('muestra una función ya agregada sin permitir seleccionarla nuevamente', async () => {
    await openPublicEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Agregar funciones existentes' }));

    const existing = await screen.findByRole('checkbox', { name: 'Seleccionar Ventas POS rapidas' });
    expect(existing).toBeDisabled();
    expect(screen.getByText('Ya agregada')).toBeInTheDocument();
  });

  it('importa varias funciones y reemplaza la matriz con la respuesta del backend', async () => {
    await openPublicEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Agregar funciones existentes' }));

    fireEvent.click(await screen.findByRole('checkbox', { name: 'Seleccionar Compras operativas' }));
    fireEvent.click(screen.getByRole('checkbox', { name: 'Seleccionar Precontabilidad para contador' }));
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 2 funciones' }));

    await waitFor(() => expect(importPlanPublicFeaturesMock).toHaveBeenCalledWith(10, [102, 103]));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Agregar funciones existentes' })).not.toBeInTheDocument());
    expect(screen.getByDisplayValue('Compras operativas')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Precontabilidad para contador')).toBeInTheDocument();
  });

  it('edita la explicacion de una funcion y la refleja en la previsualizacion', async () => {
    await openPublicEditor();

    const explanation = screen.getByLabelText('Explicacion de Ventas POS rapidas');
    fireEvent.change(explanation, { target: { value: 'Nueva ayuda visible en el signo de pregunta.' } });

    expect(screen.getByLabelText('Ventas POS rapidas: Nueva ayuda visible en el signo de pregunta.')).toBeInTheDocument();
  });

  it('cambia incluido/no incluido sin eliminar la funcion', async () => {
    await openPublicEditor();

    const row = screen.getByDisplayValue('Comprobantes por WhatsApp').closest('tr');
    expect(row).not.toBeNull();
    const checkbox = within(row as HTMLElement).getByRole('checkbox');
    fireEvent.click(checkbox);

    expect(screen.getByDisplayValue('Comprobantes por WhatsApp')).toBeInTheDocument();
    expect(checkbox).toBeChecked();
  });

  it('reordena beneficios y guarda el orden local', async () => {
    await openPublicEditor();

    fireEvent.click(screen.getByRole('button', { name: 'Bajar Ventas POS rapidas' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ficha publica' }));

    await waitFor(() => expect(savePlanPublicProfileMock).toHaveBeenCalled());
    const payload = savePlanPublicProfileMock.mock.calls[0]?.[1];
    expect(payload?.beneficios[0]?.titulo).toBe('Precontabilidad');
    expect(payload?.beneficios[1]?.titulo).toBe('Ventas POS rapidas');
  });

  it('guarda la ficha publica con los cambios editoriales', async () => {
    await openPublicEditor();

    fireEvent.change(screen.getByLabelText('Titulo publico'), { target: { value: 'Plan Pro actualizado' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ficha publica' }));

    await waitFor(() => expect(savePlanPublicProfileMock).toHaveBeenCalledWith(10, expect.objectContaining({
      landing_titulo: 'Plan Pro actualizado',
      landing_icono: 'storefront',
      landing_cta_texto: 'Solicitar mensual',
    })));
    const payload = savePlanPublicProfileMock.mock.calls.at(-1)?.[1];
    expect(payload?.beneficios[0]).toMatchObject({
      id_funcion_publica: 101,
      codigo_funcion_publica: 'VENTAS_POS_RAPIDAS',
    });
  });

  it('conserva una función manual sin referencia al catálogo', async () => {
    await openPublicEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Crear función manual' }));
    fireEvent.change(screen.getByLabelText('Titulo de funcion 4'), { target: { value: 'Beneficio manual' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ficha publica' }));

    await waitFor(() => expect(savePlanPublicProfileMock).toHaveBeenCalled());
    const payload = savePlanPublicProfileMock.mock.calls.at(-1)?.[1];
    expect(payload?.beneficios.at(-1)).toMatchObject({ titulo: 'Beneficio manual' });
    expect(payload?.beneficios.at(-1)).not.toHaveProperty('id_funcion_publica');
    expect(payload?.beneficios.at(-1)).not.toHaveProperty('codigo_funcion_publica');
  });

  it('conserva la selección y la modal si la importación falla', async () => {
    importPlanPublicFeaturesMock.mockRejectedValueOnce({ response: { data: { error: 'No fue posible importar estas funciones.' } } });
    await openPublicEditor();
    fireEvent.click(screen.getByRole('button', { name: 'Agregar funciones existentes' }));
    const option = await screen.findByRole('checkbox', { name: 'Seleccionar Compras operativas' });
    fireEvent.click(option);
    fireEvent.click(screen.getByRole('button', { name: 'Agregar 1 función' }));

    await waitFor(() => expect(Swal.fire).toHaveBeenCalledWith('No se pudieron agregar las funciones', 'No fue posible importar estas funciones.', 'error'));
    expect(screen.getByRole('dialog', { name: 'Agregar funciones existentes' })).toBeInTheDocument();
    expect(option).toBeChecked();
  });

  it('administra familia y emisiones separadas por ciclo sin alterar precios derivados', async () => {
    await openPublicEditor();

    expect(screen.getByRole('button', { name: 'Anual' })).toHaveClass('btn-primary');
    expect(screen.getByText(/7\.200 emisiones de facturación electrónica anuales/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Familia pública'), { target: { value: 'POS' } });
    fireEvent.click(screen.getByRole('button', { name: 'Mensual' }));
    fireEvent.change(screen.getByLabelText('Emisiones de facturación electrónica mensuales'), { target: { value: '300' } });
    fireEvent.click(screen.getByRole('button', { name: 'Anual' }));
    fireEvent.change(screen.getByLabelText('Emisiones de facturación electrónica anuales'), { target: { value: '3600' } });
    fireEvent.change(screen.getByLabelText('Texto visible en “Incluye”'), { target: { value: '3.600 emisiones electrónicas anuales' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ficha publica' }));

    await waitFor(() => expect(savePlanPublicProfileMock).toHaveBeenCalledWith(10, expect.objectContaining({
      familia_publica_codigo: 'POS',
      ofertas_por_ciclo: {
        MENSUAL: expect.objectContaining({ ciclo: 'MENSUAL', emisiones_facturacion_electronica: 300 }),
        ANUAL: expect.objectContaining({ ciclo: 'ANUAL', emisiones_facturacion_electronica: 3600, beneficio_emisiones: expect.objectContaining({ titulo: '3.600 emisiones electrónicas anuales' }) }),
      },
    })));
    const payload = savePlanPublicProfileMock.mock.calls.at(-1)?.[1];
    expect(payload?.ofertas_por_ciclo.ANUAL).not.toHaveProperty('precio_cobrado');
  });

  it('mantiene cambios locales si falla el guardado', async () => {
    savePlanPublicProfileMock.mockRejectedValueOnce(new Error('fallo api'));
    await openPublicEditor();

    fireEvent.change(screen.getByLabelText('Explicacion de Precontabilidad'), { target: { value: 'Texto local sin guardar.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar ficha publica' }));

    await waitFor(() => expect(swalFireMock).toHaveBeenCalledWith('Error', 'No se pudo guardar la ficha publica.', 'error'));
    expect(screen.getByDisplayValue('Texto local sin guardar.')).toBeInTheDocument();
  });

  it('no permite guardar ficha publica de un plan sin crear', async () => {
    render(<SaasPlansPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Nuevo plan' }));

    expect(screen.getByRole('tab', { name: 'Presentacion publica' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Guardar ficha publica' })).not.toBeInTheDocument();
  });
});
