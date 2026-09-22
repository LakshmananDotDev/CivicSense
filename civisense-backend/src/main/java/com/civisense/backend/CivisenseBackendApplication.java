package com.civisense.backend;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.scheduling.annotation.EnableAsync;

@SpringBootApplication
@EnableAsync
public class CivisenseBackendApplication {

	public static void main(String[] args) {
		SpringApplication.run(CivisenseBackendApplication.class, args);
	}

}
