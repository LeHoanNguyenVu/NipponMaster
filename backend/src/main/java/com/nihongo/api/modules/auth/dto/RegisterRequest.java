package com.nihongo.api.modules.auth.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import lombok.Data;

@Data
public class RegisterRequest {

    @NotBlank(message = "Họ tên không được để trống")
    @Size(min = 2, max = 150, message = "Họ tên phải từ 2-150 ký tự")
    private String fullName;

    @NotBlank(message = "Email không được để trống")
    @Email(message = "Email không hợp lệ")
    private String email;

    @NotBlank(message = "Mật khẩu không được để trống")
    @Size(min = 6, max = 100, message = "Mật khẩu phải từ 6-100 ký tự")
    private String password;

    // Cho phép chọn STUDENT hoặc TEACHER khi đăng ký (tuyệt đối không cho tự gán ADMIN)
    private String role;

    // Trình độ JLPT (dùng cho giảng viên đăng ký: N1, N2, N3...)
    private String jlptLevel;
}
