# **BÁO CÁO THIẾT KẾ SẢN PHẨM VÀ MÔ HÌNH ĐẦU RA**

## **1\. Tổng quan Sản phẩm**

## **2\. Quy trình Hoạt động Cốt lõi** 

Hệ thống được thiết kế theo mô hình vòng lặp kín hoàn toàn tự động, bao gồm 4 giai đoạn cụ thể:

* **Giai đoạn 1 \- Triển khai:** Tích hợp phần mềm vào hệ thống máy chủ của khách hàng. Agent hoạt động ở tầng quản trị, kết nối thông qua các hàm API tiêu chuẩn của Hệ điều hành mà không can thiệp vào tầng dữ liệu riêng tư.  
* **Giai đoạn 2 \- Thu thập Thông số đo lường:** Agent liên tục trích xuất 3 nhóm chỉ số phần cứng chính:  
  * Nhiệt độ hiện tại của các lõi CPU/GPU.  
  * Tỷ lệ mức độ sử dụng tài nguyên.  
  * Lượng điện năng tiêu thụ (Power draw).  
* **Giai đoạn 3 \- Phân tích và Dự báo bằng AI:** Dữ liệu đo lường được đưa vào mô hình Random Forest. Hệ thống tính toán và đưa ra cảnh báo sớm (ví dụ: *Máy chủ Node A sẽ vượt ngưỡng 85°C trong 3 phút tới với mức tải hiện tại*).  
* **Giai đoạn 4 \- Điều phối Chủ động :** Ngay khi có dự báo quá nhiệt, Bộ cân bằng tải (Load Balancer) của hệ thống tự động can thiệp. Các luồng tác vụ mới sẽ bị chặn gửi đến Node A và được chuyển hướng (route) sang Node B hoặc Node C (các máy chủ đang có nhiệt độ an toàn hơn). Node A được giải phóng tài nguyên để hạ nhiệt tự nhiên.

## **3\. Đặc tả Đầu ra Mong muốn** 

Để đáp ứng cả tầm nhìn thương mại và yêu cầu kỹ thuật cho cuộc thi, đầu ra của dự án được chia làm hai phân hệ: Đầu ra cho Bản Thương mại và Đầu ra cho Bản Thử nghiệm.

### **3.1. Phân hệ 1: Đầu ra Bản Thương mại SaaS (Tầm nhìn Sản phẩm)**

Giao diện người dùng (UI) dành cho Quản trị viên Data Center là một Dashboard trực quan trên nền tảng Web, cung cấp 3 tính năng hiển thị chính:

* **Bản đồ Nhiệt độ Thời gian thực:**  
  * Hiển thị sơ đồ cụm máy chủ dưới dạng các khối màu (Grid view).  
  * Màu sắc biến thiên theo nhiệt độ (Xanh \= Mát, Vàng \= Ấm, Đỏ \= Nóng).  
  * Giao diện thể hiện rõ luồng dịch chuyển công việc từ các khối Đỏ sang khối Xanh, minh họa tính hiệu quả của thuật toán cân bằng tải.  
* **Bảng Báo cáo Tiết kiệm & Tác động Môi trường:**  
  * *Tiết kiệm điện năng:* Tổng số kWh điện làm mát giảm thiểu được trong tuần/tháng.  
  * *Hiệu quả chi phí:* Quy đổi lượng điện năng tiết kiệm thành giá trị tài chính (USD/VND).  
  * *Báo cáo ESG:* Thống kê lượng khí thải Carbon (CO2) được cắt giảm, xuất file báo cáo định kỳ để doanh nghiệp nộp cho các cơ quan kiểm định chuẩn xanh.  
* **Module Cấu hình Cảnh báo:**  
  * Cho phép người dùng thiết lập các ngưỡng an toàn (Ví dụ: Yêu cầu hệ thống tự động điều phối khi bất kỳ máy nào chạm mốc 75°C).

## **4\. Tổng kết**

Việc xây dựng rõ ràng mô hình đầu ra giúp dự án xác định được khối lượng công việc kỹ thuật cần thiết cho bản PoC 2 node hiện tại. Đồng thời, tầm nhìn về một Dashboard giám sát chi phí và báo cáo ESG chính là điểm nhấn thương mại trọng tâm, chứng minh cho ban giám khảo thấy tính khả thi và tiềm năng kinh doanh khổng lồ của mô hình SaaS "Zero-Hardware" này.

