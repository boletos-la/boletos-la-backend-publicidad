const axios = require('axios');

class AnaliticaService {
    constructor() {
        this.baseURL = process.env.ANALITICA_API_URL;
        this.email = process.env.ANALITICA_EMAIL;
        this.password = process.env.ANALITICA_PASSWORD;
        this.token = null;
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
}

module.exports = new AnaliticaService();
