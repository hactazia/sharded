import ApiError from "./ApiError";

export default interface ApiResponse<T> {
    data: T;
    error: ApiError | null;
    request: string;
    time: number;
}