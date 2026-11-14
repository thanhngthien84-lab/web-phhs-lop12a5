# Tự tải sổ điểm trên thiết bị đã kết nối — 14/11/2026

- Tải điểm khi mở web, sau khi kết nối danh sách lớp, khi cửa sổ trở lại hoạt động, khi có mạng trở lại và mỗi 60 giây khi trang đang hiển thị. Yêu cầu tự động không mở hộp nhập mã. Thời gian nhận phụ thuộc phản hồi Google Sheet; không phải push thời gian thực.
- Sổ điểm có chỉ báo riêng: đang tải, cập nhật thành công, tải lỗi, hoặc giữ bản nháp. Chỉ báo dữ liệu chung không được coi là xác nhận sổ điểm đã mới.
- Có điểm nháp/bài mới đang soạn: cập nhật nguồn điểm đã lưu dùng cho báo cáo, giữ nguyên bảng nhập và bản nháp; sau khi xử lý bản nháp tải lại bảng điểm. Kiểm tra lại bản nháp sau phản hồi để bảo vệ thao tác gõ trong lúc tải.
- Không tự gửi điểm nháp lên Sheet. Không thay đổi backend hoặc bản ghi điểm thật khi kiểm thử.
- Kiểm thử hai trang giả lập thiết bị, chỉ có khóa đã ghi nhớ trong localStorage: mở máy sau nhận bài Chương Vecto phiên mới; có mạng trở lại nhận phiên mới; lỗi không xóa cache; thử lại thành công; quên thiết bị không đọc dữ liệu quản trị và không tự mở dialog.
