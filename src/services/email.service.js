const sgMail = require('@sendgrid/mail');

// Inicializar SendGrid con la API KEY si está configurada en las variables de entorno
if (process.env.SENDGRID_API_KEY) {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY);
}

/**
 * Genera la plantilla HTML responsive con los colores y la marca oficial de BOLETOS.LA
 */
function buildDevolucionEmailHtml({
  pasajeroNombre,
  ticketNumber,
  estado,
  montoOriginal,
  porcentajeDevolucion,
  resolucionDescripcion,
  datosBancarios,
  datosBoleto
}) {
  const isApproved = estado === 'APROBADA';

  // Cálculos financieros
  const numMontoOriginal = parseFloat(montoOriginal) || 0;
  const numPorcentaje = isApproved ? (parseFloat(porcentajeDevolucion) || 100) : 0;
  const montoDevolver = (numMontoOriginal * numPorcentaje) / 100;
  const montoRetenido = numMontoOriginal - montoDevolver;

  const formatMoney = (val) => new Intl.NumberFormat('es-CL', { style: 'currency', currency: 'CLP' }).format(val);

  const statusBgColor = isApproved ? '#10b981' : '#ef4444';
  const statusBadgeText = isApproved ? 'SOLICITUD APROBADA' : 'SOLICITUD RECHAZADA';
  const statusIcon = isApproved ? '✓' : '✕';

  return `
<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Respuesta a Solicitud de Devolución - BOLETOS.LA</title>
</head>
<body style="margin: 0; padding: 0; background-color: #f8fafc; font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #1e293b;">
  <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f8fafc; padding: 40px 10px;">
    <tr>
      <td align="center">
        <!-- Contenedor Principal -->
        <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="max-width: 600px; background-color: #ffffff; border-radius: 16px; overflow: hidden; box-shadow: 0 10px 25px -5px rgba(0, 0, 0, 0.05), 0 8px 10px -6px rgba(0, 0, 0, 0.01); border: 1px solid #e2e8f0;">
          
          <!-- Encabezado con Degradado Oficial Boletos.la -->
          <tr>
            <td style="background: linear-gradient(135deg, #00c7cc 0%, #007799 50%, #0f172a 100%); padding: 32px 40px; text-align: center;">
              <!-- Logo Boletos.la -->
              <img src="https://boletos.la/logos/logo-boletos-blanco.png" alt="BOLETOS.LA" width="180" style="max-width: 180px; height: auto; margin-bottom: 12px; display: inline-block;" onerror="this.src='https://boletos.la/logos/logo-boletos.png';" />
              <div style="color: #ffffff; font-size: 14px; font-weight: 600; letter-spacing: 2px; text-transform: uppercase; opacity: 0.9;">
                Gestión de Devoluciones
              </div>
            </td>
          </tr>

          <!-- Insignia de Estado (Badge) -->
          <tr>
            <td style="padding: 32px 40px 10px 40px; text-align: center;">
              <div style="display: inline-block; background-color: ${statusBgColor}; color: #ffffff; font-size: 13px; font-weight: 800; padding: 8px 20px; border-radius: 50px; letter-spacing: 1px; text-transform: uppercase;">
                ${statusIcon} ${statusBadgeText}
              </div>
            </td>
          </tr>

          <!-- Saludo y Mensaje Principal -->
          <tr>
            <td style="padding: 10px 40px 20px 40px;">
              <h2 style="font-size: 20px; font-weight: 700; color: #0f172a; margin-top: 0; margin-bottom: 12px;">
                Hola, ${pasajeroNombre || 'Estimado Pasajero'}
              </h2>
              <p style="font-size: 15px; line-height: 1.6; color: #475569; margin: 0;">
                Te informamos que tu solicitud de devolución para el boleto N° <strong style="color: #0f172a;">${ticketNumber}</strong> ha sido evaluada y procesada por nuestro equipo de Finanzas.
              </p>
            </td>
          </tr>

          <!-- Desglose Financiero (Si fue aprobada) -->
          ${isApproved ? `
          <tr>
            <td style="padding: 0 40px 24px 40px;">
              <table role="presentation" width="100%" border="0" cellspacing="0" cellpadding="0" style="background-color: #f1f5f9; border-radius: 12px; padding: 20px; border: 1px solid #cbd5e1;">
                <tr>
                  <td style="font-size: 13px; color: #64748b; font-weight: 600; padding-bottom: 8px;">Monto Original del Boleto:</td>
                  <td align="right" style="font-size: 14px; font-weight: 700; color: #0f172a; padding-bottom: 8px;">${formatMoney(numMontoOriginal)}</td>
                </tr>
                <tr>
                  <td style="font-size: 13px; color: #64748b; font-weight: 600; padding-bottom: 8px;">Porcentaje Aprobado:</td>
                  <td align="right" style="font-size: 14px; font-weight: 700; color: #00c7cc; padding-bottom: 8px;">${numPorcentaje}%</td>
                </tr>
                ${montoRetenido > 0 ? `
                <tr>
                  <td style="font-size: 13px; color: #ef4444; font-weight: 600; padding-bottom: 8px;">Retención por Política:</td>
                  <td align="right" style="font-size: 14px; font-weight: 700; color: #ef4444; padding-bottom: 8px;">-${formatMoney(montoRetenido)}</td>
                </tr>
                ` : ''}
                <tr style="border-top: 2px dashed #cbd5e1;">
                  <td style="font-size: 15px; font-weight: 800; color: #0f172a; padding-top: 12px;">Monto Aprobado a Transferir:</td>
                  <td align="right" style="font-size: 18px; font-weight: 900; color: #10b981; padding-top: 12px;">${formatMoney(montoDevolver)}</td>
                </tr>
              </table>
            </td>
          </tr>
          ` : ''}

          <!-- Justificación / Comentario de Finanzas -->
          ${resolucionDescripcion ? `
          <tr>
            <td style="padding: 0 40px 24px 40px;">
              <div style="background-color: #fafafa; border-left: 4px solid #00c7cc; padding: 16px; border-radius: 0 8px 8px 0;">
                <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: #64748b; margin-bottom: 4px;">
                  Detalle del Dictamen:
                </div>
                <div style="font-size: 14px; color: #334155; line-height: 1.5; font-style: italic;">
                  "${resolucionDescripcion}"
                </div>
              </div>
            </td>
          </tr>
          ` : ''}

          <!-- Datos de la Transferencia Bancaria (si fue aprobada) -->
          ${isApproved && datosBancarios ? `
          <tr>
            <td style="padding: 0 40px 24px 40px;">
              <div style="font-size: 13px; font-weight: 700; color: #0f172a; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 8px;">
                🏦 Cuenta Bancaria Registrada para el Depósito:
              </div>
              <div style="font-size: 13px; color: #475569; background-color: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 16px; line-height: 1.6;">
                • <strong>Banco:</strong> ${datosBancarios.banco || '-'}<br>
                • <strong>Tipo y N° Cuenta:</strong> ${datosBancarios.tipo_cuenta || ''} ${datosBancarios.numero_cuenta || '-'}<br>
                • <strong>Beneficiario:</strong> ${datosBancarios.nombre_beneficiario || '-'} (${datosBancarios.tipo_documento_beneficiario || ''} ${datosBancarios.documento_beneficiario || ''})
              </div>
            </td>
          </tr>
          ` : ''}

          <!-- Footer / Ayuda -->
          <tr>
            <td style="background-color: #0f172a; padding: 30px 40px; text-align: center; color: #94a3b8; font-size: 12px; line-height: 1.6;">
              <p style="margin: 0 0 10px 0; color: #ffffff; font-weight: 600;">
                BOLETOS.LA - Servicio de Atención al Cliente
              </p>
              <p style="margin: 0 0 16px 0;">
                Si tienes alguna consulta adicional sobre esta resolución, no dudes en escribirnos a 
                <a href="mailto:ayuda@boletos.la" style="color: #00c7cc; text-decoration: none; font-weight: 600;">ayuda@boletos.la</a>
              </p>
              <div style="border-top: 1px solid #334155; padding-top: 16px; color: #64748b;">
                © ${new Date().getFullYear()} BOLETOS.LA. Todos los derechos reservados.
              </div>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>
  `;
}

/**
 * Envía la respuesta por correo electrónico utilizando la API de SendGrid
 */
async function sendDevolucionNotificationEmail({
  toEmail,
  pasajeroNombre,
  ticketNumber,
  estado,
  montoOriginal,
  porcentajeDevolucion,
  resolucionDescripcion,
  datosBancarios,
  datosBoleto
}) {
  if (!toEmail || !toEmail.includes('@')) {
    console.warn(`[SendGrid Email] No se proporcionó un email válido para la devolución del ticket ${ticketNumber}`);
    return false;
  }

  const apiKey = process.env.SENDGRID_API_KEY;
  const fromEmail = process.env.SENDGRID_FROM_EMAIL || 'ayuda@boletos.la';
  const fromName = process.env.SENDGRID_FROM_NAME || 'BOLETOS.LA';

  if (!apiKey) {
    console.warn('[SendGrid Email] OMITIDO: La variable SENDGRID_API_KEY no está configurada en el archivo .env');
    return false;
  }

  const isApproved = estado === 'APROBADA';
  const subject = isApproved 
    ? `✅ Tu solicitud de devolución para el boleto N° ${ticketNumber} fue APROBADA - BOLETOS.LA`
    : `❌ Respuesta sobre tu solicitud de devolución boleto N° ${ticketNumber} - BOLETOS.LA`;

  const html = buildDevolucionEmailHtml({
    pasajeroNombre,
    ticketNumber,
    estado,
    montoOriginal,
    porcentajeDevolucion,
    resolucionDescripcion,
    datosBancarios,
    datosBoleto
  });

  const msg = {
    to: toEmail,
    from: {
      email: fromEmail,
      name: fromName
    },
    replyTo: {
      email: fromEmail,
      name: fromName
    },
    subject,
    html
  };

  try {
    sgMail.setApiKey(apiKey);
    const response = await sgMail.send(msg);
    console.log(`[SendGrid Email] ✅ Correo de devolución enviado exitosamente a: ${toEmail} (Ticket ${ticketNumber})`);
    return true;
  } catch (error) {
    console.error(`[SendGrid Email] ❌ Error enviando correo a ${toEmail}:`, error.response ? error.response.body : error.message);
    return false;
  }
}

module.exports = {
  sendDevolucionNotificationEmail,
  buildDevolucionEmailHtml
};
