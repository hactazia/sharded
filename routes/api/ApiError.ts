export default class ApiError {
    code: string;
    status: number;
    message: string;

    constructor(code: string, status: number, message: string) {
        this.code = code;
        this.status = status;
        this.message = message;
    }
}