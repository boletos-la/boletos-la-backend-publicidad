const axios = require('axios');
const mysql = require('mysql2/promise');

class AnaliticaService {
    constructor() {
        this.baseURL = process.env.ANALITICA_API_URL;
        this.email = process.env.ANALITICA_EMAIL;
        this.password = process.env.ANALITICA_PASSWORD;
        this.token = null;
        this.dbPool = null;
    }

    getDbPool() {
        if (this.dbPool) return this.dbPool;
        const host = process.env.ANALITICA_DB_HOST;
        const user = process.env.ANALITICA_DB_USER;
        const password = process.env.ANALITICA_DB_PASS;
        const database = process.env.ANALITICA_DB_NAME || 'analitica';
        if (!host || !user || !password) return null;

        this.dbPool = mysql.createPool({
            host,
            user,
            password,
            database,
            waitForConnections: true,
            connectionLimit: 5,
            connectTimeout: 8000,
        });
        return this.dbPool;
    }

    async authenticate() {
        try {
            const response = await axios.post(`${this.baseURL}/api/auth/login`, {
                email: this.email,
                password: this.password
            });
            if (response.data && response.data.token) {
                this.token = response.data.token;
            }
        } catch (error) {
            console.error('Error authenticating with Analitica API:', error.message);
            throw new Error('No se pudo autenticar con la API de Analítica');
        }
    }

    async getTicket(ticketNumber) {
        if (!this.token) {
            await this.authenticate();
        }

        try {
            const response = await axios.get(`${this.baseURL}/api/tickets/number/${ticketNumber}`, {
                headers: {
                    Authorization: `Bearer ${this.token}`
                }
            });
            return response.data;
        } catch (error) {
            // Si el token expiró (usualmente 401), re-autenticamos y probamos de nuevo
            if (error.response && error.response.status === 401) {
                await this.authenticate();
                const retryResponse = await axios.get(`${this.baseURL}/api/tickets/number/${ticketNumber}`, {
                    headers: {
                        Authorization: `Bearer ${this.token}`
                    }
                });
                return retryResponse.data;
            }
            
            if (error.response && error.response.status === 404) {
                return null; // Ticket no encontrado
            }
            console.error('Error fetching ticket from Analitica API:', error.message);
            throw new Error('Error al consultar el ticket en la API de Analítica');
        }
    }

    /**
     * Registra los boletos confirmados en la tabla `ticket_events` de la BD Analítica.
     * Solo se invoca en ventas exitosas y trunca IDs largos para respetar los varchar(10/20).
     */
    async registrarTicketEvents({ payload_request, payload_response, totem_id, tipo_pos, metodo_pago }) {
        const pool = this.getDbPool();
        if (!pool) return { skipped: true, reason: 'ANALITICA_DB_* no configurado' };

        const data = payload_response?.data || {};
        const tickets = Array.isArray(data.tickets) && data.tickets.length > 0
            ? data.tickets
            : (Array.isArray(data.ticketNumbers) ? data.ticketNumbers.map(tn => ({ ticketNumber: tn })) : [{ ticketNumber: 'N/A' }]);

        const totalAmount = Number(payload_request?.totalAmount || data.totalAmount || 0);
        const serviceFee = Number(payload_request?.serviceFee || data.serviceFee || 0);
        const discountAmount = Number(payload_request?.discountAmount || data.discountAmount || 0);
        const unitServiceFee = Math.round(serviceFee / Math.max(1, tickets.length));
        const unitDiscount = Math.round(discountAmount / Math.max(1, tickets.length));

        const sql = `
            INSERT INTO ticket_events (
                first_name, last_name, phone, email, document_number, document_type_code, document_type_name,
                seat_number, seat_type, trip_id, origin_id, destination_id, origin_title, destination_title,
                departure_date, departure_time, arrival_time, duration, bus_type, company, empresa_transporte,
                seat_price, total_booking_price, payment_status, created_at, ticket_number,
                payment_amount, payment_paid, origen_transaccion, tipo_pago, id_pos, codigoAutorizacion,
                descuento, monto_final, cargo_por_servicio, empresa_convenio, convenio, connection_id
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `;

        for (const t of tickets) {
            const p = t.pasajero || t.passenger || {};
            const ticketNum = String(t.ticketNumber || t.boleto || data.bookingId || 'N/A').slice(0, 20);
            const seatNum = String(t.asiento || p.seatNumber || payload_request?.seats?.[0] || '').slice(0, 10);
            const seatPrice = Number(t.precioFinal || t.originalPrice || Math.round(totalAmount / Math.max(1, tickets.length)));
            const company = String(payload_request?.company || t.carrierName || 'Pullman Costa').slice(0, 50);

            const values = [
                String(p.firstName || 'PASAJERO').slice(0, 100),
                String(p.lastName || 'TOTEM').slice(0, 100),
                String(p.phoneNumber || '+56912345678').slice(0, 50),
                String(p.email || 'totem@boletos.la').slice(0, 150),
                String(p.documentNumber || '11111111-1').slice(0, 50),
                String(p.documentType || 'RUT').slice(0, 50),
                String(p.documentType || 'RUT').slice(0, 50),
                seatNum,
                String(t.seatClass || payload_request?.serviceClass || 'Salón Cama').slice(0, 20),
                String(payload_request?.serviceId || '').slice(0, 20),
                String(payload_request?.originId || '').slice(0, 10),
                String(payload_request?.destinationId || '').slice(0, 10),
                String(payload_request?.origin || '').slice(0, 150),
                String(payload_request?.destination || '').slice(0, 150),
                payload_request?.departureDate ? String(payload_request.departureDate).slice(0, 10) : null,
                payload_request?.departureTime ? String(payload_request.departureTime).slice(0, 8) : null,
                payload_request?.arrivalTime ? String(payload_request.arrivalTime).slice(0, 8) : null,
                String(payload_request?.duration || '').slice(0, 20),
                String(payload_request?.busType || payload_request?.serviceClass || 'Salón Cama').slice(0, 50),
                company,
                company,
                seatPrice,
                totalAmount,
                'completed',
                ticketNum,
                totalAmount,
                1,
                'TOTEM_CHILE',
                String(metodo_pago || tipo_pos || 'pos').slice(0, 50),
                String(totem_id || '').slice(0, 20),
                String(data.codigoAutorizacion || '').slice(0, 20),
                unitDiscount,
                totalAmount,
                unitServiceFee,
                payload_request?.empresaConvenio ? String(payload_request.empresaConvenio).slice(0, 100) : null,
                payload_request?.convenio ? String(payload_request.convenio).slice(0, 100) : null,
                String(data.bookingId || data.retailerBookingNumber || '').slice(0, 20),
            ];

            await pool.execute(sql, values);
        }

        return { inserted: tickets.length };
    }
}

module.exports = new AnaliticaService();
