package com.aytugakin.ttexecuter.api;

import com.aytugakin.ttexecuter.api.DataWorkbookReader.InvalidWorkbookException;
import java.io.IOException;
import java.io.InputStream;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Filling in a plan's data with Excel. */
@RestController
class DataWorkbookController {

    @GetMapping("/api/template.xlsx")
    ResponseEntity<byte[]> template() {
        return Xlsx.download("Ders Programı Şablonu", DataWorkbookWriter.template());
    }

    /** Only reads the workbook. Saving the result, as a new plan or over an old one, is a separate request. */
    @PostMapping("/api/import")
    PlanInput read(@RequestParam MultipartFile file) throws IOException, InvalidWorkbookException {
        try (InputStream content = file.getInputStream()) {
            return DataWorkbookReader.read(content);
        }
    }

    @ExceptionHandler
    ProblemDetail handle(InvalidWorkbookException e) {
        ProblemDetail body = ProblemDetail.forStatusAndDetail(HttpStatus.UNPROCESSABLE_CONTENT, e.getMessage());
        body.setProperty("code", "WORKBOOK");
        body.setProperty("problems", e.problems());
        return body;
    }
}
