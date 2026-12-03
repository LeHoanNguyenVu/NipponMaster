package com.nihongo.api.modules.auth.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import lombok.Data;

@Data
public class LoginRequest {

    @NotBlank(message = "Email không được để trống")
    @Email(message = "Email không hợp lệ")
    private String email;

    @NotBlank(message = "Mật khẩu không được để trống")
    private String password;

    // Cổng đăng nhập người dùng chọn trên UI (STUDENT / TEACHER); ADMIN luôn tự nhận diện qua tài khoản
    private String expectedRole;
}
